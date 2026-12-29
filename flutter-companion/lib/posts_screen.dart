import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'api_service.dart';

class PostsScreen extends StatefulWidget {
  final String serverOrigin;
  final String playerName;
  final String playerPhoto;

  const PostsScreen({
    super.key,
    required this.serverOrigin,
    required this.playerName,
    required this.playerPhoto,
  });

  @override
  State<PostsScreen> createState() => _PostsScreenState();
}

class _PostsScreenState extends State<PostsScreen> {
  static const _storageKey = 'lega_mobile_posts_v1';
  final _picker = ImagePicker();
  final _textCtrl = TextEditingController();
  final _summaryCtrl = TextEditingController();

  String _game = 'EA SPORTS FC';
  String _uploadedImageUrl = '';
  bool _uploading = false;
  List<Map<String, dynamic>> _posts = [];

  @override
  void initState() {
    super.initState();
    _loadPosts();
  }

  Future<void> _loadPosts() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_storageKey);
    if (raw != null && raw.isNotEmpty) {
      final decoded = jsonDecode(raw) as List<dynamic>;
      if (mounted) {
        setState(() {
          _posts = decoded.map((e) => Map<String, dynamic>.from(e as Map)).toList();
        });
      }
    }
  }

  Future<void> _savePosts() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_storageKey, jsonEncode(_posts));
  }

  Future<void> _pickAndUploadPhoto() async {
    final file = await _picker.pickImage(source: ImageSource.gallery, maxWidth: 960, imageQuality: 78);
    if (file == null) return;
    setState(() => _uploading = true);
    try {
      final url = await LegaApiService.uploadPickedImage(widget.serverOrigin, file);
      if (mounted) {
        setState(() => _uploadedImageUrl = url);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Picha ya highlight imepakiwa!')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Hitilafu: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  Future<void> _publishPost() async {
    final text = _textCtrl.text.trim();
    if (text.isEmpty && _uploadedImageUrl.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Andika ujumbe au chagua picha kwanza.')),
      );
      return;
    }

    final post = <String, dynamic>{
      'id': 'p_${DateTime.now().millisecondsSinceEpoch}',
      'authorName': widget.playerName,
      'authorPhoto': widget.playerPhoto,
      'game': _game,
      'matchSummary': _summaryCtrl.text.trim(),
      'content': text,
      'imageUrl': _uploadedImageUrl,
      'likes': 0,
      'createdAt': DateTime.now().toIso8601String(),
    };

    setState(() {
      _posts.insert(0, post);
      _textCtrl.clear();
      _summaryCtrl.clear();
      _uploadedImageUrl = '';
    });
    await _savePosts();
  }

  @override
  void dispose() {
    _textCtrl.dispose();
    _summaryCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const Text(
          'Post & Highlights',
          style: TextStyle(fontSize: 24, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 6),
        const Text(
          'Shiriki matokeo na picha za mechi moja kwa moja kutoka kwenye simu yako.',
          style: TextStyle(fontSize: 13, color: Colors.white60),
        ),
        const SizedBox(height: 16),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: const Color(0xFF0D1330),
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: const Color(0xFF2563EB).withAlpha(65)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              DropdownButtonFormField<String>(
                value: _game,
                decoration: const InputDecoration(
                  labelText: 'Mchezo',
                  border: OutlineInputBorder(),
                ),
                items: kGames.map((g) => DropdownMenuItem(value: g, child: Text(g))).toList(),
                onChanged: (v) => setState(() => _game = v ?? 'EA SPORTS FC'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _summaryCtrl,
                decoration: const InputDecoration(
                  labelText: 'Match summary (mf. Real Madrid 3 - 1 Barca)',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _textCtrl,
                maxLines: 3,
                decoration: const InputDecoration(
                  labelText: 'Andika habari au maelezo ya highlight...',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 12),
              if (_uploadedImageUrl.isNotEmpty) ...[
                ClipRRect(
                  borderRadius: BorderRadius.circular(12),
                  child: Image.network(
                    LegaApiService.resolveMediaUrl(widget.serverOrigin, _uploadedImageUrl),
                    height: 160,
                    cacheWidth: 640,
                    fit: BoxFit.cover,
                    errorBuilder: (_, __, ___) => const SizedBox.shrink(),
                  ),
                ),
                const SizedBox(height: 10),
              ],
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _uploading ? null : _pickAndUploadPhoto,
                      icon: const Icon(Icons.photo_library_outlined),
                      label: Text(_uploading ? 'Inapakia...' : 'Picha kutoka simu'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: ElevatedButton.icon(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF2563EB),
                        foregroundColor: Colors.white,
                        minimumSize: const Size.fromHeight(44),
                      ),
                      onPressed: _uploading ? null : _publishPost,
                      icon: const Icon(Icons.send),
                      label: const Text('Post'),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        if (_posts.isEmpty)
          const Padding(
            padding: EdgeInsets.all(24),
            child: Center(
              child: Text(
                'Bado hakuna post kwenye simu hii.',
                style: TextStyle(color: Colors.white54),
              ),
            ),
          )
        else
          ..._posts.map((post) {
            final img = post['imageUrl']?.toString() ?? '';
            final summary = post['matchSummary']?.toString() ?? '';
            return Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: const Color(0xFF0D1330),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: const Color(0xFF2563EB).withAlpha(45)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        post['authorName']?.toString() ?? 'Player',
                        style: const TextStyle(fontWeight: FontWeight.bold),
                      ),
                      Text(
                        post['game']?.toString() ?? '',
                        style: const TextStyle(fontSize: 12, color: Color(0xFFA78BFA)),
                      ),
                    ],
                  ),
                  if (summary.isNotEmpty) ...[
                    const SizedBox(height: 6),
                    Text(
                      summary,
                      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFFFCD34D)),
                    ),
                  ],
                  if ((post['content']?.toString() ?? '').isNotEmpty) ...[
                    const SizedBox(height: 6),
                    Text(post['content'].toString()),
                  ],
                  if (img.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(12),
                      child: Image.network(
                        LegaApiService.resolveMediaUrl(widget.serverOrigin, img),
                        height: 190,
                        width: double.infinity,
                        cacheWidth: 640,
                        fit: BoxFit.cover,
                        errorBuilder: (_, __, ___) => const SizedBox.shrink(),
                      ),
                    ),
                  ],
                ],
              ),
            );
          }),
        const SizedBox(height: 12),
        const Text(
          'Kumbuka: Picha zinapakiwa moja kwa moja kwenye server ya LEGA (/api/uploads). Ili posts zisawazishwe moja kwa moja na Firebase Firestore kutoka ndani ya APK, ongeza faili la google-services.json kutoka Firebase Console.',
          style: TextStyle(fontSize: 11, color: Colors.white54),
        ),
      ],
    );
  }
}
