import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter_foreground_task/flutter_foreground_task.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:http/http.dart' as http;
import 'package:web_socket_channel/web_socket_channel.dart';

const String kDefaultServerOrigin =
    'https://ais-pre-ntl6jascdfg74fusqifxuo-344862703937.europe-west2.run.app';

const List<String> kGames = [
  'eFootball',
  'EA SPORTS FC',
  'FC Mobile',
  'FIFA Mods',
  'Other',
];

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  FlutterForegroundTask.initCommunicationPort();
  runApp(const LegaBroadcasterApp());
}

class LegaBroadcasterApp extends StatelessWidget {
  const LegaBroadcasterApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'LEGA GAMING LIVE',
      debugShowCheckedModeBanner: false,
      theme: ThemeData.dark().copyWith(
        scaffoldBackgroundColor: const Color(0xFF06091A),
        colorScheme: const ColorScheme.dark(
          primary: Color(0xFF2563EB),
          secondary: Color(0xFF7C3AED),
          surface: Color(0xFF0D1330),
        ),
      ),
      home: const BroadcasterHomePage(),
    );
  }
}

class BroadcasterHomePage extends StatefulWidget {
  const BroadcasterHomePage({super.key});

  @override
  State<BroadcasterHomePage> createState() => _BroadcasterHomePageState();
}

class _BroadcasterHomePageState extends State<BroadcasterHomePage> {
  final _serverCtrl = TextEditingController(text: kDefaultServerOrigin);
  final _nameCtrl = TextEditingController(text: 'Lega Pro Player');
  final _titleCtrl = TextEditingController(text: 'Live Match Gameplay');
  final _inviteCtrl = TextEditingController();
  final _chatCtrl = TextEditingController();

  String _game = 'FC Mobile';
  String _privacy = 'public';
  bool _includeMic = true;
  bool _isLive = false;
  bool _busy = false;
  String? _statusMessage;
  String? _streamId;
  int _viewerCount = 0;
  int _likesCount = 0;

  WebSocketChannel? _channel;
  StreamSubscription? _wsSub;
  MediaStream? _localStream;
  final Map<String, RTCPeerConnection> _viewerPcs = {};
  final List<Map<String, dynamic>> _chat = [];

  List<Map<String, dynamic>> _iceServers = [
    {
      'urls': ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'],
    },
  ];

  @override
  void initState() {
    super.initState();
    _initForegroundTask();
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
    final chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    final suffix = List.generate(12, (_) => chars[rand.nextInt(chars.length)]).join();
    return '${prefix}_$suffix';
  }

  Future<void> _loadIceServers(String origin) async {
    try {
      final res = await http.get(Uri.parse('$origin/api/ice-servers'));
      if (res.statusCode == 200) {
        final jsonMap = jsonDecode(res.body) as Map<String, dynamic>;
        final servers = jsonMap['iceServers'];
        if (servers is List && servers.isNotEmpty) {
          _iceServers = servers.cast<Map<String, dynamic>>();
        }
      }
    } catch (_) {
      // Keep default public STUN server list
    }
  }

  void _sendWs(Map<String, dynamic> payload) {
    _channel?.sink.add(jsonEncode(payload));
  }

  Future<void> _startBroadcast() async {
    final origin = _serverCtrl.text.trim().replaceAll(RegExp(r'/+$'), '');
    final hostName = _nameCtrl.text.trim();
    final title = _titleCtrl.text.trim();
    if (origin.isEmpty || hostName.isEmpty || title.isEmpty) {
      setState(() => _statusMessage = 'Jaza server URL, jina lako, na kichwa cha mechi.');
      return;
    }
    if (_privacy == 'private' && _inviteCtrl.text.trim().length < 4) {
      setState(() => _statusMessage = 'Private stream inahitaji invite code ya herufi 4 au zaidi.');
      return;
    }

    setState(() {
      _busy = true;
      _statusMessage = null;
    });

    try {
      await _loadIceServers(origin);

      // Request notification permission on Android 13+
      final notifPerm = await FlutterForegroundTask.checkNotificationPermission();
      if (notifPerm != NotificationPermission.granted) {
        await FlutterForegroundTask.requestNotificationPermission();
      }

      // Capture real Android screen using MediaProjection (via flutter_webrtc)
      final mediaStream = await navigator.mediaDevices.getDisplayMedia({
        'video': {
          'mandatory': {
            'minWidth': '720',
            'minHeight': '1280',
            'minFrameRate': '30',
          },
        },
        'audio': _includeMic,
      });

      // Start foreground service safely after MediaProjection permission is granted (Android 14+)
      try {
        await FlutterForegroundTask.startService(
          serviceId: 1001,
          serviceTypes: [
            ForegroundServiceTypes.mediaProjection,
            if (_includeMic) ForegroundServiceTypes.microphone,
          ],
          notificationTitle: 'LEGA GAMING LIVE',
          notificationText: 'Unarusha skrini live: $title',
        );
      } catch (_) {
        // Proceed if plugin's internal projection foreground service is already active
      }

      if (_includeMic && mediaStream.getAudioTracks().isEmpty) {
        try {
          final mic = await navigator.mediaDevices.getUserMedia({
            'audio': true,
            'video': false,
          });
          for (final track in mic.getAudioTracks()) {
            await mediaStream.addTrack(track);
          }
        } catch (_) {
          // Continue broadcasting video without mic if declined
        }
      }

      final streamId = _makeId('live');
      final hostId = _makeId('mob');
      _localStream = mediaStream;
      _streamId = streamId;

      final wsUrl = origin.replaceFirst('https://', 'wss://').replaceFirst('http://', 'ws://') + '/ws';
      final channel = WebSocketChannel.connect(Uri.parse(wsUrl));
      _channel = channel;

      _wsSub = channel.stream.listen(
        (raw) => _handleWsMessage(raw, streamId),
        onError: (_) {
          if (mounted) {
            setState(() => _statusMessage = 'Muunganiko wa server umekatika.');
          }
        },
        onDone: () {
          if (_isLive && mounted) {
            _stopBroadcast();
          }
        },
      );

      _sendWs({
        'type': 'identity:set',
        'userId': hostId,
        'displayName': hostName,
        'photoURL': '',
      });

      _sendWs({
        'type': 'room:create',
        'streamId': streamId,
        'hostId': hostId,
        'hostName': hostName,
        'hostPhoto': '',
        'hostVerified': false,
        'title': title,
        'game': _game,
        'privacy': _privacy,
        'inviteCode': _privacy == 'private' ? _inviteCtrl.text.trim() : '',
        'allowChat': true,
        'allowAudio': _includeMic,
        'quality': '720p30',
        'sourceType': 'screen',
      });

      setState(() {
        _isLive = true;
        _viewerCount = 0;
        _likesCount = 0;
        _chat.clear();
        _statusMessage = 'Live! Fungua $_game sasa uanze kucheza.';
      });
    } catch (e) {
      await _cleanupResources();
      setState(() => _statusMessage = 'Imeshindikana kuanza live: $e');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _handleWsMessage(dynamic raw, String streamId) async {
    final map = jsonDecode(raw.toString()) as Map<String, dynamic>;
    final type = map['type'] as String?;

    if (type == 'webrtc:viewer-joined') {
      final viewerPeerId = map['viewerPeerId'] as String?;
      if (viewerPeerId != null) {
        await _createOfferForViewer(streamId, viewerPeerId);
      }
      return;
    }

    if (type == 'webrtc:answer') {
      final fromPeerId = map['fromPeerId'] as String?;
      final sdp = map['sdp'] as Map<String, dynamic>?;
      final pc = fromPeerId != null ? _viewerPcs[fromPeerId] : null;
      if (pc != null && sdp != null) {
        await pc.setRemoteDescription(
          RTCSessionDescription(sdp['sdp'] as String?, sdp['type'] as String?),
        );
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

    if (type == 'room:stats' || type == 'reaction:burst') {
      if (mounted) {
        setState(() {
          if (map['viewerCount'] is int) _viewerCount = map['viewerCount'] as int;
          if (map['likesCount'] is int) _likesCount = map['likesCount'] as int;
        });
      }
      return;
    }

    if (type == 'chat:message' && map['message'] is Map<String, dynamic>) {
      if (mounted) {
        setState(() {
          _chat.add(map['message'] as Map<String, dynamic>);
          if (_chat.length > 60) _chat.removeAt(0);
        });
      }
    }
  }

  Future<void> _createOfferForViewer(String streamId, String viewerPeerId) async {
    final stream = _localStream;
    if (stream == null) return;

    final existing = _viewerPcs.remove(viewerPeerId);
    await existing?.close();

    final pc = await createPeerConnection({'iceServers': _iceServers});
    _viewerPcs[viewerPeerId] = pc;

    for (final track in stream.getTracks()) {
      await pc.addTrack(track, stream);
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
      _sendWs({'type': 'room:end', 'streamId': _streamId});
    }
    for (final pc in _viewerPcs.values) {
      await pc.close();
    }
    _viewerPcs.clear();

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

    await FlutterForegroundTask.stopService();
  }

  Future<void> _stopBroadcast() async {
    await _cleanupResources();
    if (mounted) {
      setState(() {
        _isLive = false;
        _statusMessage = 'Live stream imesimamishwa.';
      });
    }
  }

  void _sendChat() {
    final text = _chatCtrl.text.trim();
    if (text.isEmpty || _streamId == null) return;
    _sendWs({
      'type': 'chat:send',
      'streamId': _streamId,
      'text': text,
      'senderName': _nameCtrl.text.trim(),
      'senderPhoto': '',
    });
    _chatCtrl.clear();
  }

  @override
  void dispose() {
    _cleanupResources();
    _serverCtrl.dispose();
    _nameCtrl.dispose();
    _titleCtrl.dispose();
    _inviteCtrl.dispose();
    _chatCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        backgroundColor: const Color(0xFF080D24),
        title: const Text(
          'LEGA GAMING LIVE',
          style: TextStyle(fontWeight: FontWeight.w800, letterSpacing: 1),
        ),
        actions: [
          if (_isLive)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 2),
                decoration: BoxDecoration(
                  color: Colors.red.shade600,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: const Text(
                  'LIVE',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
                ),
              ),
            ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (_statusMessage != null)
            Container(
              margin: const EdgeInsets.only(bottom: 14),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: _isLive ? const Color(0xFF0F2B24) : const Color(0xFF1A153A),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: _isLive ? const Color(0xFF10B981) : const Color(0xFF7C3AED),
                ),
              ),
              child: Text(_statusMessage!, style: const TextStyle(fontSize: 13)),
            ),
          if (!_isLive) ...[
            TextField(
              controller: _serverCtrl,
              decoration: const InputDecoration(
                labelText: 'LEGA Server URL',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _nameCtrl,
              decoration: const InputDecoration(
                labelText: 'Jina lako (Streamer Name)',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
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
              decoration: const InputDecoration(
                labelText: 'Mchezo',
                border: OutlineInputBorder(),
              ),
              items: kGames.map((g) => DropdownMenuItem(value: g, child: Text(g))).toList(),
              onChanged: (v) => setState(() => _game = v ?? 'FC Mobile'),
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              value: _privacy,
              decoration: const InputDecoration(
                labelText: 'Faragha (Privacy)',
                border: OutlineInputBorder(),
              ),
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
                decoration: const InputDecoration(
                  labelText: 'Invite Code',
                  border: OutlineInputBorder(),
                ),
              ),
            ],
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Washa Sauti / Mic'),
              value: _includeMic,
              onChanged: (v) => setState(() => _includeMic = v),
            ),
            const SizedBox(height: 12),
            SizedBox(
              height: 52,
              child: ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFFDC2626),
                  foregroundColor: Colors.white,
                ),
                onPressed: _busy ? null : _startBroadcast,
                icon: const Icon(Icons.screen_share),
                label: Text(_busy ? 'Inaomba ruhusa...' : 'Go Live (Share Screen)'),
              ),
            ),
          ] else ...[
            Card(
              color: const Color(0xFF0D1330),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceAround,
                  children: [
                    Column(
                      children: [
                        Text(
                          '$_viewerCount',
                          style: const TextStyle(fontSize: 24, fontWeight: FontWeight.bold),
                        ),
                        const Text('Watazamaji', style: TextStyle(fontSize: 12, color: Colors.grey)),
                      ],
                    ),
                    Column(
                      children: [
                        Text(
                          '$_likesCount',
                          style: const TextStyle(fontSize: 24, fontWeight: FontWeight.bold),
                        ),
                        const Text('Likes', style: TextStyle(fontSize: 12, color: Colors.grey)),
                      ],
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 12),
            SizedBox(
              height: 48,
              child: ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFFDC2626),
                  foregroundColor: Colors.white,
                ),
                onPressed: _stopBroadcast,
                icon: const Icon(Icons.stop),
                label: const Text('End Stream'),
              ),
            ),
            const SizedBox(height: 16),
            const Text('Live Chat', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
            const SizedBox(height: 8),
            Container(
              height: 220,
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: const Color(0xFF0D1330),
                borderRadius: BorderRadius.circular(12),
              ),
              child: _chat.isEmpty
                  ? const Center(child: Text('Hakuna ujumbe bado...'))
                  : ListView.builder(
                      itemCount: _chat.length,
                      itemBuilder: (_, i) {
                        final msg = _chat[i];
                        return Padding(
                          padding: const EdgeInsets.only(bottom: 6),
                          child: Text('${msg['senderName']}: ${msg['text']}'),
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
                      hintText: 'Andika ujumbe...',
                      border: OutlineInputBorder(),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                IconButton.filled(
                  onPressed: _sendChat,
                  icon: const Icon(Icons.send),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}
