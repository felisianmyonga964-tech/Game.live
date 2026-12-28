import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'api_service.dart';

class ProfileScreen extends StatefulWidget {
  final String serverOrigin;
  final String playerName;
  final String username;
  final String bio;
  final String favoriteGame;
  final String photoUrl;
  final Future<void> Function({
    required String serverOrigin,
    required String playerName,
    required String username,
    required String bio,
    required String favoriteGame,
    required String photoUrl,
  }) onSaveProfile;

  const ProfileScreen({
    super.key,
    required this.serverOrigin,
    required this.playerName,
    required this.username,
    required this.bio,
    required this.favoriteGame,
    required this.photoUrl,
    required this.onSaveProfile,
  });

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  final _picker = ImagePicker();
  late TextEditingController _serverCtrl;
  late TextEditingController _nameCtrl;
  late TextEditingController _userCtrl;
  late TextEditingController _bioCtrl;
  late String _game;
  late String _photoUrl;
  bool _uploading = false;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _serverCtrl = TextEditingController(text: widget.serverOrigin);
    _nameCtrl = TextEditingController(text: widget.playerName);
    _userCtrl = TextEditingController(text: widget.username);
    _bioCtrl = TextEditingController(text: widget.bio);
    _game = widget.favoriteGame;
    _photoUrl = widget.photoUrl;
  }

  Future<void> _pickPhoto(ImageSource source) async {
    final file = await _picker.pickImage(source: source, maxWidth: 800, imageQuality: 85);
    if (file == null) return;
    setState(() => _uploading = true);
    try {
      final url = await LegaApiService.uploadPickedImage(_serverCtrl.text, file);
      if (mounted) {
        setState(() => _photoUrl = url);
        await widget.onSaveProfile(
          serverOrigin: LegaApiService.normalizeOrigin(_serverCtrl.text),
          playerName: _nameCtrl.text.trim().isEmpty ? widget.playerName : _nameCtrl.text.trim(),
          username: _userCtrl.text.trim().isEmpty ? widget.username : _userCtrl.text.trim(),
          bio: _bioCtrl.text.trim(),
          favoriteGame: _game,
          photoUrl: url,
        );
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Picha ya profile imehifadhiwa!')),
          );
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Imeshindikana kupakia picha: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    await widget.onSaveProfile(
      serverOrigin: LegaApiService.normalizeOrigin(_serverCtrl.text),
      playerName: _nameCtrl.text.trim().isEmpty ? 'Lega Player' : _nameCtrl.text.trim(),
      username: _userCtrl.text.trim().isEmpty ? 'legaplayer' : _userCtrl.text.trim(),
      bio: _bioCtrl.text.trim(),
      favoriteGame: _game,
      photoUrl: _photoUrl,
    );
    if (mounted) {
      setState(() => _saving = false);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Profile imesasishwa!')),
      );
    }
  }

  @override
  void dispose() {
    _serverCtrl.dispose();
    _nameCtrl.dispose();
    _userCtrl.dispose();
    _bioCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final resolvedPhoto = LegaApiService.resolveMediaUrl(_serverCtrl.text, _photoUrl);

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            color: const Color(0xFF0D1330),
            borderRadius: BorderRadius.circular(22),
            border: Border.all(color: const Color(0xFF2563EB).withAlpha(70)),
          ),
          child: Column(
            children: [
              Stack(
                children: [
                  CircleAvatar(
                    radius: 48,
                    backgroundColor: const Color(0xFF2563EB),
                    backgroundImage: resolvedPhoto.isNotEmpty ? NetworkImage(resolvedPhoto) : null,
                    child: resolvedPhoto.isEmpty
                        ? Text(
                            (_nameCtrl.text.isNotEmpty ? _nameCtrl.text[0] : 'L').toUpperCase(),
                            style: const TextStyle(fontSize: 32, fontWeight: FontWeight.bold, color: Colors.white),
                          )
                        : null,
                  ),
                  Positioned(
                    right: 0,
                    bottom: 0,
                    child: InkWell(
                      onTap: _uploading ? null : () => _pickPhoto(ImageSource.gallery),
                      child: Container(
                        width: 34,
                        height: 34,
                        decoration: BoxDecoration(
                          color: const Color(0xFF2563EB),
                          shape: BoxShape.circle,
                          border: Border.all(color: const Color(0xFF06091A), width: 2),
                        ),
                        child: _uploading
                            ? const Padding(
                                padding: EdgeInsets.all(8),
                                child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                              )
                            : const Icon(Icons.camera_alt, size: 17, color: Colors.white),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Text(
                _nameCtrl.text.isEmpty ? 'Lega Player' : _nameCtrl.text,
                style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
              ),
              Text(
                '@${_userCtrl.text} · $_game',
                style: const TextStyle(fontSize: 12, color: Colors.white60),
              ),
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  OutlinedButton.icon(
                    onPressed: _uploading ? null : () => _pickPhoto(ImageSource.gallery),
                    icon: const Icon(Icons.photo_library_outlined, size: 16),
                    label: const Text('Gallery'),
                  ),
                  const SizedBox(width: 10),
                  OutlinedButton.icon(
                    onPressed: _uploading ? null : () => _pickPhoto(ImageSource.camera),
                    icon: const Icon(Icons.camera_alt_outlined, size: 16),
                    label: const Text('Camera'),
                  ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: const Color(0xFF0D1330),
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: const Color(0xFF2563EB).withAlpha(55)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                'Hariri Profile & Server',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _nameCtrl,
                decoration: const InputDecoration(
                  labelText: 'Jina la Mchezaji',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _userCtrl,
                decoration: const InputDecoration(
                  labelText: 'Username',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                value: _game,
                decoration: const InputDecoration(
                  labelText: 'Mchezo Pendwa',
                  border: OutlineInputBorder(),
                ),
                items: kGames.map((g) => DropdownMenuItem(value: g, child: Text(g))).toList(),
                onChanged: (v) => setState(() => _game = v ?? 'EA SPORTS FC'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _bioCtrl,
                maxLines: 2,
                decoration: const InputDecoration(
                  labelText: 'Bio fupi',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _serverCtrl,
                decoration: const InputDecoration(
                  labelText: 'LEGA Server URL',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 14),
              SizedBox(
                height: 48,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF2563EB),
                    foregroundColor: Colors.white,
                  ),
                  onPressed: _saving ? null : _save,
                  child: Text(_saving ? 'Inahifadhi...' : 'Hifadhi Mabadiliko'),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
