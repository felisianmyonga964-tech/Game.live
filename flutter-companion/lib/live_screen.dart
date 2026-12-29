import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter_foreground_task/flutter_foreground_task.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:web_socket_channel/web_socket_channel.dart';
import 'api_service.dart';

class LiveScreen extends StatefulWidget {
  final String serverOrigin;
  final String playerName;
  final String playerPhoto;
  final int initialMode; // 0 = Watch Live, 1 = Go Live

  const LiveScreen({
    super.key,
    required this.serverOrigin,
    required this.playerName,
    required this.playerPhoto,
    this.initialMode = 1,
  });

  @override
  State<LiveScreen> createState() => _LiveScreenState();
}

class _LiveScreenState extends State<LiveScreen> {
  final _titleCtrl = TextEditingController(text: 'Live Match Gameplay');
  final _inviteCtrl = TextEditingController();
  final _chatCtrl = TextEditingController();
  final _remoteRenderer = RTCVideoRenderer();

  late int _tabMode; // 0 = Watch, 1 = Go Live
  String _game = 'FC Mobile';
  String _privacy = 'public';
  bool _includeMic = true;
  bool _lowRamMode = true;
  bool _isHosting = false;
  bool _isWatching = false;
  bool _busy = false;
  String? _statusMessage;
  String? _streamId;
  int _viewerCount = 0;
  int _likesCount = 0;

  List<Map<String, dynamic>> _rooms = [];
  bool _loadingRooms = false;
  List<Map<String, dynamic>> _iceServers = [
    {
      'urls': ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'],
    },
  ];

  WebSocketChannel? _channel;
  StreamSubscription? _wsSub;
  MediaStream? _localStream;
  final Map<String, RTCPeerConnection> _viewerPcs = {};
  RTCPeerConnection? _watchPc;
  final List<Map<String, dynamic>> _chat = [];

  @override
  void initState() {
    super.initState();
    _tabMode = widget.initialMode;
    _initRenderer();
    _initForegroundTask();
    _refreshRooms();
  }

  Future<void> _initRenderer() async {
    await _remoteRenderer.initialize();
  }

  void _initForegroundTask() {
    FlutterForegroundTask.init(
      androidNotificationOptions: AndroidNotificationOptions(
        channelId: 'lega_live_screen_channel',
        channelName: 'LEGA Live Screen Stream',
        channelDescription: 'Keeps live game screen broadcasting active while playing.',
        channelImportance: NotificationChannelImportance.LOW,
        priority: NotificationPriority.LOW,
      ),
      iosNotificationOptions: const IOSNotificationOptions(),
      foregroundTaskOptions: ForegroundTaskOptions(
        eventAction: ForegroundTaskEventAction.nothing(),
        allowWakeLock: true,
      ),
    );
  }

  String _makeId(String prefix) {
    final rand = Random.secure();
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    final suffix = List.generate(12, (_) => chars[rand.nextInt(chars.length)]).join();
    return '${prefix}_$suffix';
  }

  Future<void> _refreshRooms() async {
    setState(() => _loadingRooms = true);
    final list = await LegaApiService.fetchActiveRooms(widget.serverOrigin);
    if (mounted) {
      setState(() {
        _rooms = list;
        _loadingRooms = false;
      });
    }
  }

  void _sendWs(Map<String, dynamic> payload) {
    _channel?.sink.add(jsonEncode(payload));
  }

  String _wsUrl(String origin) {
    final clean = LegaApiService.normalizeOrigin(origin);
    return '${clean.replaceFirst('https://', 'wss://').replaceFirst('http://', 'ws://')}/ws';
  }

  Future<void> _startBroadcast() async {
    final origin = LegaApiService.normalizeOrigin(widget.serverOrigin);
    final title = _titleCtrl.text.trim();
    if (title.isEmpty) {
      setState(() => _statusMessage = 'Weka kichwa cha mechi kwanza.');
      return;
    }
    if (_privacy == 'private' && _inviteCtrl.text.trim().length < 4) {
      setState(() => _statusMessage = 'Private stream inahitaji invite code ya herufi 4+.');
      return;
    }

    setState(() {
      _busy = true;
      _statusMessage = null;
    });

    try {
      _iceServers = await LegaApiService.fetchIceServers(origin);

      final notifPerm = await FlutterForegroundTask.checkNotificationPermission();
      if (notifPerm != NotificationPermission.granted) {
        await FlutterForegroundTask.requestNotificationPermission();
      }

      // 1. Request Android screen capture consent FIRST (required before starting mediaProjection FGS on Android 14+)
      final granted = await Helper.requestCapturePermission();
      if (!granted) {
        if (mounted) {
          setState(() {
            _statusMessage = 'Ruhusa ya kushare skrini ilikataliwa.';
            _busy = false;
          });
        }
        return;
      }

      // 2. Start mediaProjection foreground service BEFORE getDisplayMedia (prevents Android 10-15 SecurityException crash)
      try {
        final isRunning = await FlutterForegroundTask.isRunningService;
        if (isRunning) {
          await FlutterForegroundTask.restartService();
        } else {
          await FlutterForegroundTask.startService(
            serviceId: 1001,
            notificationTitle: 'LEGA GAMING LIVE',
            notificationText: 'Unarusha skrini live: $title',
          );
        }
        await Future.delayed(const Duration(milliseconds: 300));
      } catch (_) {
        // Proceed if foreground service is already active
      }

      // 3. Start WebRTC screen capture with safe mobile constraints (audio attached separately via mic)
      final mediaStream = await navigator.mediaDevices.getDisplayMedia({
        'video': {
          'deviceId': 'broadcast',
          'selector': 'screen',
        },
        'audio': false,
      });

      if (_includeMic && mediaStream.getAudioTracks().isEmpty) {
        try {
          final mic = await navigator.mediaDevices.getUserMedia({'audio': true, 'video': false});
          for (final track in mic.getAudioTracks()) {
            await mediaStream.addTrack(track);
          }
        } catch (_) {
          // Continue video stream if mic permission declined
        }
      }

      final streamId = _makeId('live');
      final hostId = _makeId('mob');
      _localStream = mediaStream;
      _streamId = streamId;

      final channel = WebSocketChannel.connect(Uri.parse(_wsUrl(origin)));
      _channel = channel;

      _wsSub = channel.stream.listen(
        (raw) => _handleHostWsMessage(raw, streamId),
        onError: (_) {
          if (mounted) setState(() => _statusMessage = 'Muunganiko wa server umekatika.');
        },
        onDone: () {
          if (_isHosting && mounted) _stopSession();
        },
      );

      _sendWs({
        'type': 'identity:set',
        'userId': hostId,
        'displayName': widget.playerName,
        'photoURL': widget.playerPhoto,
      });

      _sendWs({
        'type': 'room:create',
        'streamId': streamId,
        'hostId': hostId,
        'hostName': widget.playerName,
        'hostPhoto': widget.playerPhoto,
        'hostVerified': false,
        'title': title,
        'game': _game,
        'privacy': _privacy,
        'inviteCode': _privacy == 'private' ? _inviteCtrl.text.trim() : '',
        'allowChat': true,
        'allowAudio': _includeMic,
        'quality': _lowRamMode ? '480p24' : '720p30',
        'sourceType': 'screen',
      });

      if (mounted) {
        setState(() {
          _isHosting = true;
          _isWatching = false;
          _viewerCount = 0;
          _likesCount = 0;
          _chat.clear();
          _statusMessage = 'Live! Fungua $_game sasa uanze kucheza.';
        });
      }
    } catch (e) {
      await _cleanupResources();
      if (mounted) setState(() => _statusMessage = 'Imeshindikana kuanza live: $e');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _joinRoomToWatch(Map<String, dynamic> room) async {
    final streamId = room['streamId']?.toString() ?? '';
    if (streamId.isEmpty) return;

    await _cleanupResources();
    setState(() {
      _busy = true;
      _statusMessage = 'Inaunganisha kwenye live stream...';
    });

    try {
      final origin = LegaApiService.normalizeOrigin(widget.serverOrigin);
      _iceServers = await LegaApiService.fetchIceServers(origin);

      final channel = WebSocketChannel.connect(Uri.parse(_wsUrl(origin)));
      _channel = channel;
      _streamId = streamId;

      _wsSub = channel.stream.listen(
        (raw) => _handleViewerWsMessage(raw, streamId),
        onError: (_) {
          if (mounted) setState(() => _statusMessage = 'Muunganiko umekatika.');
        },
        onDone: () {
          if (_isWatching && mounted) _stopSession();
        },
      );

      _sendWs({
        'type': 'identity:set',
        'userId': _makeId('v'),
        'displayName': widget.playerName,
        'photoURL': widget.playerPhoto,
      });

      _sendWs({
        'type': 'room:join',
        'streamId': streamId,
        'displayName': widget.playerName,
      });

      if (mounted) {
        setState(() {
          _isWatching = true;
          _isHosting = false;
          _viewerCount = (room['viewerCount'] is int) ? room['viewerCount'] as int : 0;
          _likesCount = (room['likesCount'] is int) ? room['likesCount'] as int : 0;
          _chat.clear();
          _statusMessage = 'Unatazama: ${room['title'] ?? 'Live Match'}';
        });
      }
    } catch (e) {
      await _cleanupResources();
      if (mounted) setState(() => _statusMessage = 'Imeshindikana kujiunga: $e');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _handleHostWsMessage(dynamic raw, String streamId) async {
    final map = jsonDecode(raw.toString()) as Map<String, dynamic>;
    final type = map['type'] as String?;

    if (type == 'webrtc:viewer-joined') {
      final viewerPeerId = map['viewerPeerId'] as String?;
      if (viewerPeerId != null) await _createOfferForViewer(streamId, viewerPeerId);
      return;
    }
    if (type == 'webrtc:answer') {
      final fromPeerId = map['fromPeerId'] as String?;
      final sdp = map['sdp'] as Map<String, dynamic>?;
      final pc = fromPeerId != null ? _viewerPcs[fromPeerId] : null;
      if (pc != null && sdp != null) {
        await pc.setRemoteDescription(RTCSessionDescription(sdp['sdp'] as String?, sdp['type'] as String?));
      }
      return;
    }
    if (type == 'webrtc:ice-candidate') {
      final fromPeerId = map['fromPeerId'] as String?;
      final candidateMap = map['candidate'] as Map<String, dynamic>?;
      final pc = fromPeerId != null ? _viewerPcs[fromPeerId] : null;
      if (pc != null && candidateMap != null) {
        await pc.addCandidate(
          RTCIceCandidate(
            candidateMap['candidate'] as String?,
            candidateMap['sdpMid'] as String?,
            candidateMap['sdpMLineIndex'] as int?,
          ),
        );
      }
      return;
    }
    if (type == 'webrtc:viewer-left') {
      final viewerPeerId = map['viewerPeerId'] as String?;
      final pc = viewerPeerId != null ? _viewerPcs.remove(viewerPeerId) : null;
      await pc?.close();
      return;
    }
    _handleSharedRoomEvents(map);
  }

  Future<void> _handleViewerWsMessage(dynamic raw, String streamId) async {
    final map = jsonDecode(raw.toString()) as Map<String, dynamic>;
    final type = map['type'] as String?;

    if (type == 'room:joined' && map['chatHistory'] is List) {
      if (mounted) {
        setState(() {
          _chat.clear();
          for (final item in map['chatHistory'] as List) {
            if (item is Map) _chat.add(Map<String, dynamic>.from(item));
          }
        });
      }
      return;
    }

    if (type == 'room:ended') {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Mtangazaji amemaliza live stream.')),
        );
        await _stopSession();
      }
      return;
    }

    if (type == 'webrtc:offer') {
      final fromPeerId = map['fromPeerId'] as String?;
      final sdp = map['sdp'] as Map<String, dynamic>?;
      if (sdp == null) return;
      await _watchPc?.close();
      final pc = await createPeerConnection({'iceServers': _iceServers});
      _watchPc = pc;

      pc.onTrack = (event) {
        if (event.streams.isNotEmpty && mounted) {
          setState(() => _remoteRenderer.srcObject = event.streams[0]);
        }
      };

      pc.onIceCandidate = (candidate) {
        if (candidate.candidate != null) {
          _sendWs({
            'type': 'webrtc:ice-candidate',
            'streamId': streamId,
            'targetPeerId': fromPeerId,
            'candidate': {
              'candidate': candidate.candidate,
              'sdpMid': candidate.sdpMid,
              'sdpMLineIndex': candidate.sdpMLineIndex,
            },
          });
        }
      };

      await pc.setRemoteDescription(RTCSessionDescription(sdp['sdp'] as String?, sdp['type'] as String?));
      final answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      _sendWs({
        'type': 'webrtc:answer',
        'streamId': streamId,
        'sdp': {'type': answer.type, 'sdp': answer.sdp},
      });
      return;
    }

    if (type == 'webrtc:ice-candidate') {
      final candidateMap = map['candidate'] as Map<String, dynamic>?;
      if (_watchPc != null && candidateMap != null) {
        await _watchPc!.addCandidate(
          RTCIceCandidate(
            candidateMap['candidate'] as String?,
            candidateMap['sdpMid'] as String?,
            candidateMap['sdpMLineIndex'] as int?,
          ),
        );
      }
      return;
    }

    _handleSharedRoomEvents(map);
  }

  void _handleSharedRoomEvents(Map<String, dynamic> map) {
    final type = map['type'] as String?;
    if (type == 'room:stats' || type == 'reaction:burst') {
      if (mounted) {
        setState(() {
          if (map['viewerCount'] is int) _viewerCount = map['viewerCount'] as int;
          if (map['likesCount'] is int) _likesCount = map['likesCount'] as int;
        });
      }
      return;
    }
    if (type == 'chat:message' && map['message'] is Map) {
      if (mounted) {
        setState(() {
          _chat.add(Map<String, dynamic>.from(map['message'] as Map));
          final cap = _lowRamMode ? 40 : 60;
          if (_chat.length > cap) _chat.removeAt(0);
        });
      }
    }
  }

  Future<void> _createOfferForViewer(String streamId, String viewerPeerId) async {
    final stream = _localStream;
    if (stream == null) return;
    final old = _viewerPcs.remove(viewerPeerId);
    await old?.close();

    final pc = await createPeerConnection({'iceServers': _iceServers});
    _viewerPcs[viewerPeerId] = pc;
    for (final track in stream.getTracks()) {
      final sender = await pc.addTrack(track, stream);
      if (_lowRamMode && track.kind == 'video') {
        try {
          final params = sender.parameters;
          if (params.encodings != null && params.encodings!.isNotEmpty) {
            final enc = params.encodings![0];
            enc.maxBitrate = 850000;
            enc.maxFramerate = 24;
            enc.scaleResolutionDownBy = 1.5;
            await sender.setParameters(params);
          }
        } catch (_) {
          // Keep default encoder parameters if platform rejects tuning
        }
      }
    }
    pc.onIceCandidate = (candidate) {
      if (candidate.candidate != null) {
        _sendWs({
          'type': 'webrtc:ice-candidate',
          'streamId': streamId,
          'targetPeerId': viewerPeerId,
          'candidate': {
            'candidate': candidate.candidate,
            'sdpMid': candidate.sdpMid,
            'sdpMLineIndex': candidate.sdpMLineIndex,
          },
        });
      }
    };
    final offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    _sendWs({
      'type': 'webrtc:offer',
      'streamId': streamId,
      'targetPeerId': viewerPeerId,
      'sdp': {'type': offer.type, 'sdp': offer.sdp},
    });
  }

  Future<void> _cleanupResources() async {
    if (_streamId != null) {
      _sendWs({'type': _isHosting ? 'room:end' : 'room:leave', 'streamId': _streamId});
    }
    for (final pc in _viewerPcs.values) {
      await pc.close();
    }
    _viewerPcs.clear();
    await _watchPc?.close();
    _watchPc = null;
    _remoteRenderer.srcObject = null;

    if (_localStream != null) {
      for (final track in _localStream!.getTracks()) {
        await track.stop();
      }
      await _localStream!.dispose();
      _localStream = null;
    }

    await _wsSub?.cancel();
    _wsSub = null;
    await _channel?.sink.close();
    _channel = null;
    _streamId = null;

    try {
      if (await FlutterForegroundTask.isRunningService) {
        await FlutterForegroundTask.stopService();
      }
    } catch (_) {
      // Ignore if not running
    }
  }

  Future<void> _stopSession() async {
    await _cleanupResources();
    if (mounted) {
      setState(() {
        _isHosting = false;
        _isWatching = false;
        _statusMessage = 'Live stream imesimamishwa.';
      });
      _refreshRooms();
    }
  }

  void _sendChat() {
    final text = _chatCtrl.text.trim();
    if (text.isEmpty || _streamId == null) return;
    _sendWs({
      'type': 'chat:send',
      'streamId': _streamId,
      'text': text,
      'senderName': widget.playerName,
      'senderPhoto': widget.playerPhoto,
    });
    _chatCtrl.clear();
  }

  void _sendReaction(String kind) {
    if (_streamId == null) return;
    _sendWs({'type': 'reaction:send', 'streamId': _streamId, 'kind': kind});
  }

  @override
  void dispose() {
    _cleanupResources();
    _remoteRenderer.dispose();
    _titleCtrl.dispose();
    _inviteCtrl.dispose();
    _chatCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final inSession = _isHosting || _isWatching;

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (!inSession) ...[
          Row(
            children: [
              Expanded(
                child: ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: _tabMode == 0 ? const Color(0xFF2563EB) : const Color(0xFF0D1330),
                    foregroundColor: Colors.white,
                  ),
                  onPressed: () {
                    setState(() => _tabMode = 0);
                    _refreshRooms();
                  },
                  icon: const Icon(Icons.live_tv, size: 18),
                  label: const Text('Watch Live'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: _tabMode == 1 ? const Color(0xFFDC2626) : const Color(0xFF0D1330),
                    foregroundColor: Colors.white,
                  ),
                  onPressed: () => setState(() => _tabMode = 1),
                  icon: const Icon(Icons.screen_share, size: 18),
                  label: const Text('Go Live'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
        ],
        if (_statusMessage != null)
          Container(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: inSession ? const Color(0xFF0F2B24) : const Color(0xFF1A153A),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(
                color: inSession ? const Color(0xFF10B981) : const Color(0xFF7C3AED),
              ),
            ),
            child: Text(_statusMessage!, style: const TextStyle(fontSize: 13)),
          ),
        if (inSession) ...[
          if (_isWatching)
            ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: AspectRatio(
                aspectRatio: 16 / 9,
                child: Container(
                  color: Colors.black,
                  child: RTCVideoView(_remoteRenderer, objectFit: RTCVideoViewObjectFit.RTCVideoViewObjectFitContain),
                ),
              ),
            ),
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: const Color(0xFF0D1330),
              borderRadius: BorderRadius.circular(14),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceAround,
              children: [
                Column(children: [
                  Text('$_viewerCount', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
                  const Text('Watazamaji', style: TextStyle(fontSize: 11, color: Colors.white60)),
                ]),
                Column(children: [
                  Text('$_likesCount', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
                  const Text('Likes', style: TextStyle(fontSize: 11, color: Colors.white60)),
                ]),
                IconButton(
                  onPressed: () => _sendReaction('heart'),
                  icon: const Icon(Icons.favorite, color: Colors.redAccent),
                ),
                IconButton(
                  onPressed: () => _sendReaction('fire'),
                  icon: const Icon(Icons.local_fire_department, color: Colors.amber),
                ),
              ],
            ),
          ),
          const SizedBox(height: 10),
          SizedBox(
            height: 46,
            child: ElevatedButton.icon(
              style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFDC2626), foregroundColor: Colors.white),
              onPressed: _stopSession,
              icon: const Icon(Icons.stop),
              label: Text(_isHosting ? 'End Stream' : 'Leave Stream'),
            ),
          ),
          const SizedBox(height: 14),
          const Text('Live Viewer Chat', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
          const SizedBox(height: 8),
          Container(
            height: 220,
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: const Color(0xFF0D1330),
              borderRadius: BorderRadius.circular(12),
            ),
            child: _chat.isEmpty
                ? const Center(child: Text('Hakuna ujumbe bado...', style: TextStyle(color: Colors.white54)))
                : ListView.builder(
                    itemCount: _chat.length,
                    itemBuilder: (_, i) {
                      final msg = _chat[i];
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 6),
                        child: Text(
                          '${msg['senderName']}: ${msg['text']}',
                          style: const TextStyle(fontSize: 13),
                        ),
                      );
                    },
                  ),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _chatCtrl,
                  decoration: const InputDecoration(
                    hintText: 'Andika ujumbe live...',
                    border: OutlineInputBorder(),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              IconButton.filled(onPressed: _sendChat, icon: const Icon(Icons.send)),
            ],
          ),
        ] else if (_tabMode == 0) ...[
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text('Active Live Streams', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
              TextButton.icon(
                onPressed: _loadingRooms ? null : _refreshRooms,
                icon: const Icon(Icons.refresh, size: 16),
                label: const Text('Refresh'),
              ),
            ],
          ),
          if (_loadingRooms)
            const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()))
          else if (_rooms.isEmpty)
            const Padding(
              padding: EdgeInsets.all(24),
              child: Center(
                child: Text('Hakuna mtu aliye live kwa sasa.', style: TextStyle(color: Colors.white54)),
              ),
            )
          else
            ..._rooms.map((r) {
              return Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: const Color(0xFF0D1330),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: Colors.redAccent.withAlpha(110)),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.podcasts, color: Colors.redAccent, size: 28),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(r['title']?.toString() ?? 'Live Match', style: const TextStyle(fontWeight: FontWeight.bold)),
                          Text(
                            '${r['hostName']} · ${r['game']} · ${r['viewerCount'] ?? 0} watching',
                            style: const TextStyle(fontSize: 11, color: Colors.white60),
                          ),
                        ],
                      ),
                    ),
                    ElevatedButton(
                      style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFDC2626), foregroundColor: Colors.white),
                      onPressed: _busy ? null : () => _joinRoomToWatch(r),
                      child: const Text('Watch'),
                    ),
                  ],
                ),
              );
            }),
        ] else ...[
          TextField(
            controller: _titleCtrl,
            decoration: const InputDecoration(
              labelText: 'Kichwa cha Mechi (Stream Title)',
              border: OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            value: _game,
            decoration: const InputDecoration(labelText: 'Mchezo', border: OutlineInputBorder()),
            items: kGames.map((g) => DropdownMenuItem(value: g, child: Text(g))).toList(),
            onChanged: (v) => setState(() => _game = v ?? 'FC Mobile'),
          ),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            value: _privacy,
            decoration: const InputDecoration(labelText: 'Faragha (Privacy)', border: OutlineInputBorder()),
            items: const [
              DropdownMenuItem(value: 'public', child: Text('Public')),
              DropdownMenuItem(value: 'followers', child: Text('Followers')),
              DropdownMenuItem(value: 'private', child: Text('Private (Invite Code)')),
            ],
            onChanged: (v) => setState(() => _privacy = v ?? 'public'),
          ),
          if (_privacy == 'private') ...[
            const SizedBox(height: 12),
            TextField(
              controller: _inviteCtrl,
              decoration: const InputDecoration(labelText: 'Invite Code', border: OutlineInputBorder()),
            ),
          ],
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Washa Sauti / Mic'),
            value: _includeMic,
            onChanged: (v) => setState(() => _includeMic = v),
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Hali ya Simu za RAM 3GB+ (Laini)'),
            subtitle: const Text(
              'Inapunguza matumizi ya RAM na data (480p · 24fps) ili app isijifunge.',
              style: TextStyle(fontSize: 11, color: Colors.white60),
            ),
            value: _lowRamMode,
            onChanged: (v) => setState(() => _lowRamMode = v),
          ),
          const SizedBox(height: 12),
          SizedBox(
            height: 52,
            child: ElevatedButton.icon(
              style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFDC2626), foregroundColor: Colors.white),
              onPressed: _busy ? null : _startBroadcast,
              icon: const Icon(Icons.screen_share),
              label: Text(_busy ? 'Inaomba ruhusa...' : 'Go Live (Share Screen)'),
            ),
          ),
        ],
      ],
    );
  }
}
