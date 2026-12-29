import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'ai_screen.dart';
import 'api_service.dart';

class LeagueScreen extends StatefulWidget {
  final String serverOrigin;
  const LeagueScreen({super.key, required this.serverOrigin});

  @override
  State<LeagueScreen> createState() => _LeagueScreenState();
}

class _LeagueScreenState extends State<LeagueScreen> {
  static const _fixturesKey = 'lega_mobile_fixtures_v1';
  static const _tableKey = 'lega_mobile_table_v1';
  final _picker = ImagePicker();

  int _subTab = 0; // 0 = Fixtures, 1 = League Table
  bool _adminUnlocked = false; // held in memory only
  bool _uploadingLogo = false;

  List<Map<String, dynamic>> _fixtures = [];
  List<Map<String, dynamic>> _standings = [];

  @override
  void initState() {
    super.initState();
    _loadLocalData();
  }

  Future<void> _loadLocalData() async {
    final prefs = await SharedPreferences.getInstance();
    final fRaw = prefs.getString(_fixturesKey);
    final tRaw = prefs.getString(_tableKey);
    if (mounted) {
      setState(() {
        if (fRaw != null && fRaw.isNotEmpty) {
          _fixtures = (jsonDecode(fRaw) as List<dynamic>)
              .map((e) => Map<String, dynamic>.from(e as Map))
              .toList();
        }
        if (tRaw != null && tRaw.isNotEmpty) {
          _standings = (jsonDecode(tRaw) as List<dynamic>)
              .map((e) => Map<String, dynamic>.from(e as Map))
              .toList();
          _sortStandings();
        }
      });
    }
  }

  Future<void> _saveFixtures() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_fixturesKey, jsonEncode(_fixtures));
  }

  Future<void> _saveTable() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_tableKey, jsonEncode(_standings));
  }

  void _sortStandings() {
    _standings.sort((a, b) {
      final ptsDiff = ((b['points'] ?? 0) as int) - ((a['points'] ?? 0) as int);
      if (ptsDiff != 0) return ptsDiff;
      final gdB = ((b['gf'] ?? 0) as int) - ((b['ga'] ?? 0) as int);
      final gdA = ((a['gf'] ?? 0) as int) - ((a['ga'] ?? 0) as int);
      return gdB - gdA;
    });
  }

  Future<void> _unlockAdminDialog() async {
    bool configured = true;
    try {
      final status = await LegaApiService.checkAdminStatus(widget.serverOrigin);
      configured = status['configured'] == true;
    } catch (_) {
      // Fall back to verify mode if status endpoint is unreachable
    }

    if (!mounted) return;
    final ctrl = TextEditingController();
    String? errMsg;
    bool busy = false;

    await showDialog<void>(
      context: context,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setDlg) {
            return AlertDialog(
              backgroundColor: const Color(0xFF0D1330),
              title: Text(configured ? 'Fungua Admin Edit' : 'Weka Admin Passcode'),
              content: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    configured
                        ? 'Weka admin passcode ili uhariri jedwali la ligi.'
                        : 'Hakuna passcode iliyowekwa bado. Weka passcode yako mara moja.',
                    style: const TextStyle(fontSize: 12, color: Colors.white70),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: ctrl,
                    obscureText: true,
                    decoration: const InputDecoration(
                      labelText: 'Admin Passcode',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  if (errMsg != null) ...[
                    const SizedBox(height: 8),
                    Text(errMsg!, style: const TextStyle(color: Colors.redAccent, fontSize: 12)),
                  ],
                ],
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.of(ctx).pop(),
                  child: const Text('Funga'),
                ),
                ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF7C3AED),
                    foregroundColor: Colors.white,
                  ),
                  onPressed: busy
                      ? null
                      : () async {
                          setDlg(() {
                            busy = true;
                            errMsg = null;
                          });
                          try {
                            await LegaApiService.verifyOrSetupAdmin(
                              widget.serverOrigin,
                              passcode: ctrl.text,
                              configured: configured,
                            );
                            if (mounted) {
                              setState(() => _adminUnlocked = true);
                            }
                            if (ctx.mounted) Navigator.of(ctx).pop();
                          } catch (e) {
                            setDlg(() {
                              errMsg = e.toString().replaceFirst('Exception: ', '');
                              busy = false;
                            });
                          }
                        },
                  child: Text(busy ? 'Inakagua...' : 'Fungua'),
                ),
              ],
            );
          },
        );
      },
    );
    ctrl.dispose();
  }

  Future<String?> _pickLogoUpload() async {
    final file = await _picker.pickImage(source: ImageSource.gallery, maxWidth: 512, imageQuality: 78);
    if (file == null) return null;
    setState(() => _uploadingLogo = true);
    try {
      return await LegaApiService.uploadPickedImage(widget.serverOrigin, file);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Hitilafu ya logo: $e')));
      }
      return null;
    } finally {
      if (mounted) setState(() => _uploadingLogo = false);
    }
  }

  Future<void> _openAddFixtureDialog() async {
    final p1Name = TextEditingController();
    final p1Team = TextEditingController(text: 'Real Madrid');
    final p2Name = TextEditingController();
    final p2Team = TextEditingController(text: 'Barcelona');
    final dateCtrl = TextEditingController(text: DateTime.now().toIso8601String().substring(0, 10));
    final timeCtrl = TextEditingController(text: '21:00');
    String p1Logo = '';
    String p2Logo = '';
    String p1Photo = '';
    String p2Photo = '';

    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          backgroundColor: const Color(0xFF0D1330),
          title: const Text('Mechi Mpya (Fixture)'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: p1Name,
                  decoration: const InputDecoration(labelText: 'Mchezaji 1', border: OutlineInputBorder()),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: p1Team,
                  decoration: const InputDecoration(labelText: 'Timu 1', border: OutlineInputBorder()),
                ),
                Wrap(
                  spacing: 6,
                  children: [
                    TextButton.icon(
                      onPressed: _uploadingLogo
                          ? null
                          : () async {
                              final u = await _pickLogoUpload();
                              if (u != null) setDlg(() => p1Logo = u);
                            },
                      icon: const Icon(Icons.shield_outlined, size: 15),
                      label: Text(p1Logo.isEmpty ? 'Logo 1' : 'Logo 1 OK', style: const TextStyle(fontSize: 12)),
                    ),
                    TextButton.icon(
                      onPressed: _uploadingLogo
                          ? null
                          : () async {
                              final u = await _pickLogoUpload();
                              if (u != null) setDlg(() => p1Photo = u);
                            },
                      icon: const Icon(Icons.person_outline, size: 15),
                      label: Text(p1Photo.isEmpty ? 'Picha 1' : 'Picha 1 OK', style: const TextStyle(fontSize: 12)),
                    ),
                  ],
                ),
                const Divider(),
                TextField(
                  controller: p2Name,
                  decoration: const InputDecoration(labelText: 'Mchezaji 2', border: OutlineInputBorder()),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: p2Team,
                  decoration: const InputDecoration(labelText: 'Timu 2', border: OutlineInputBorder()),
                ),
                Wrap(
                  spacing: 6,
                  children: [
                    TextButton.icon(
                      onPressed: _uploadingLogo
                          ? null
                          : () async {
                              final u = await _pickLogoUpload();
                              if (u != null) setDlg(() => p2Logo = u);
                            },
                      icon: const Icon(Icons.shield_outlined, size: 15),
                      label: Text(p2Logo.isEmpty ? 'Logo 2' : 'Logo 2 OK', style: const TextStyle(fontSize: 12)),
                    ),
                    TextButton.icon(
                      onPressed: _uploadingLogo
                          ? null
                          : () async {
                              final u = await _pickLogoUpload();
                              if (u != null) setDlg(() => p2Photo = u);
                            },
                      icon: const Icon(Icons.person_outline, size: 15),
                      label: Text(p2Photo.isEmpty ? 'Picha 2' : 'Picha 2 OK', style: const TextStyle(fontSize: 12)),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: dateCtrl,
                        decoration: const InputDecoration(labelText: 'Tarehe', border: OutlineInputBorder()),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: TextField(
                        controller: timeCtrl,
                        decoration: const InputDecoration(labelText: 'Saa', border: OutlineInputBorder()),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Ghairi')),
            ElevatedButton(
              style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF2563EB), foregroundColor: Colors.white),
              onPressed: () async {
                if (p1Team.text.trim().isEmpty || p2Team.text.trim().isEmpty) return;
                setState(() {
                  _fixtures.insert(0, {
                    'id': 'f_${DateTime.now().millisecondsSinceEpoch}',
                    'p1Name': p1Name.text.trim().isEmpty ? 'Player 1' : p1Name.text.trim(),
                    'p1Team': p1Team.text.trim(),
                    'p1Logo': p1Logo,
                    'p1Photo': p1Photo,
                    'p2Name': p2Name.text.trim().isEmpty ? 'Player 2' : p2Name.text.trim(),
                    'p2Team': p2Team.text.trim(),
                    'p2Logo': p2Logo,
                    'p2Photo': p2Photo,
                    'date': dateCtrl.text.trim(),
                    'time': timeCtrl.text.trim(),
                    'score1': 0,
                    'score2': 0,
                    'finished': false,
                  });
                });
                await _saveFixtures();
                if (ctx.mounted) Navigator.of(ctx).pop();
              },
              child: const Text('Hifadhi'),
            ),
          ],
        ),
      ),
    );
    p1Name.dispose();
    p1Team.dispose();
    p2Name.dispose();
    p2Team.dispose();
    dateCtrl.dispose();
    timeCtrl.dispose();
  }

  Future<void> _openOddsDialog(int index) async {
    if (!_adminUnlocked) return;
    final f = _fixtures[index];
    final o1Ctrl = TextEditingController(text: f['odds1']?.toString() ?? '');
    final oXCtrl = TextEditingController(text: f['oddsX']?.toString() ?? '');
    final o2Ctrl = TextEditingController(text: f['odds2']?.toString() ?? '');
    String? errMsg;
    final pattern = RegExp(r'^[0-9]{1,3}(\.[0-9]{1,2})?$');

    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          backgroundColor: const Color(0xFF0D1330),
          title: const Text('Panga Odds (Admin)'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                '${f['p1Name']} vs ${f['p2Name']}',
                style: const TextStyle(fontSize: 12, color: Colors.white70, fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: o1Ctrl,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: const InputDecoration(
                        labelText: '1',
                        hintText: '1.85',
                        border: OutlineInputBorder(),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: oXCtrl,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: const InputDecoration(
                        labelText: 'X',
                        hintText: '3.20',
                        border: OutlineInputBorder(),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: o2Ctrl,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: const InputDecoration(
                        labelText: '2',
                        hintText: '2.40',
                        border: OutlineInputBorder(),
                      ),
                    ),
                  ),
                ],
              ),
              if (errMsg != null) ...[
                const SizedBox(height: 8),
                Text(errMsg!, style: const TextStyle(color: Colors.redAccent, fontSize: 12)),
              ],
            ],
          ),
          actions: [
            TextButton(
              onPressed: () async {
                setState(() {
                  _fixtures[index]['odds1'] = '';
                  _fixtures[index]['oddsX'] = '';
                  _fixtures[index]['odds2'] = '';
                });
                await _saveFixtures();
                if (ctx.mounted) Navigator.of(ctx).pop();
              },
              child: const Text('Clear', style: TextStyle(color: Colors.white70)),
            ),
            TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Ghairi')),
            ElevatedButton(
              style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF2563EB), foregroundColor: Colors.white),
              onPressed: () async {
                final v1 = o1Ctrl.text.trim();
                final vX = oXCtrl.text.trim();
                final v2 = o2Ctrl.text.trim();
                for (final v in [v1, vX, v2]) {
                  if (v.isNotEmpty && !pattern.hasMatch(v)) {
                    setDlg(() => errMsg = 'Weka namba sahihi (mfano: 1.85, 3.20, 2.40).');
                    return;
                  }
                }
                setState(() {
                  _fixtures[index]['odds1'] = v1;
                  _fixtures[index]['oddsX'] = vX;
                  _fixtures[index]['odds2'] = v2;
                });
                await _saveFixtures();
                if (ctx.mounted) Navigator.of(ctx).pop();
              },
              child: const Text('Hifadhi'),
            ),
          ],
        ),
      ),
    );
    o1Ctrl.dispose();
    oXCtrl.dispose();
    o2Ctrl.dispose();
  }

  Future<void> _openRowEditor({int? index}) async {
    final existing = index != null ? _standings[index] : null;
    final teamCtrl = TextEditingController(text: existing?['team']?.toString() ?? '');
    final playerCtrl = TextEditingController(text: existing?['player']?.toString() ?? '');
    final wCtrl = TextEditingController(text: '${existing?['w'] ?? 0}');
    final dCtrl = TextEditingController(text: '${existing?['d'] ?? 0}');
    final lCtrl = TextEditingController(text: '${existing?['l'] ?? 0}');
    final gfCtrl = TextEditingController(text: '${existing?['gf'] ?? 0}');
    final gaCtrl = TextEditingController(text: '${existing?['ga'] ?? 0}');
    final ptsCtrl = TextEditingController(text: '${existing?['points'] ?? 0}');
    String logo = existing?['logo']?.toString() ?? '';

    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          backgroundColor: const Color(0xFF0D1330),
          title: Text(existing == null ? 'Ongeza Timu kwenye Jedwali' : 'Hariri Timu & Pointi'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextButton.icon(
                  onPressed: _uploadingLogo
                      ? null
                      : () async {
                          final u = await _pickLogoUpload();
                          if (u != null) setDlg(() => logo = u);
                        },
                  icon: const Icon(Icons.shield_outlined),
                  label: Text(logo.isEmpty ? 'Weka Logo ya Timu (Simu)' : 'Logo imepakiwa (Badilisha)'),
                ),
                TextField(
                  controller: teamCtrl,
                  decoration: const InputDecoration(labelText: 'Jina la Timu', border: OutlineInputBorder()),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: playerCtrl,
                  decoration: const InputDecoration(labelText: 'Jina la Mchezaji', border: OutlineInputBorder()),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: wCtrl,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(labelText: 'W', border: OutlineInputBorder()),
                      ),
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: TextField(
                        controller: dCtrl,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(labelText: 'D', border: OutlineInputBorder()),
                      ),
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: TextField(
                        controller: lCtrl,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(labelText: 'L', border: OutlineInputBorder()),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: gfCtrl,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(labelText: 'GF', border: OutlineInputBorder()),
                      ),
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: TextField(
                        controller: gaCtrl,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(labelText: 'GA', border: OutlineInputBorder()),
                      ),
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: TextField(
                        controller: ptsCtrl,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(labelText: 'PTS', border: OutlineInputBorder()),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          actions: [
            if (index != null)
              TextButton(
                onPressed: () async {
                  setState(() => _standings.removeAt(index));
                  await _saveTable();
                  if (ctx.mounted) Navigator.of(ctx).pop();
                },
                child: const Text('Futa', style: TextStyle(color: Colors.redAccent)),
              ),
            TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Ghairi')),
            ElevatedButton(
              style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF2563EB), foregroundColor: Colors.white),
              onPressed: () async {
                final team = teamCtrl.text.trim();
                if (team.isEmpty) return;
                final w = int.tryParse(wCtrl.text) ?? 0;
                final d = int.tryParse(dCtrl.text) ?? 0;
                final l = int.tryParse(lCtrl.text) ?? 0;
                final gf = int.tryParse(gfCtrl.text) ?? 0;
                final ga = int.tryParse(gaCtrl.text) ?? 0;
                final ptsInput = int.tryParse(ptsCtrl.text);
                final pts = ptsInput != null && ptsInput >= 0 ? ptsInput : (w * 3 + d);

                final row = <String, dynamic>{
                  'team': team,
                  'player': playerCtrl.text.trim().isEmpty ? 'Player' : playerCtrl.text.trim(),
                  'logo': logo,
                  'p': w + d + l,
                  'w': w,
                  'd': d,
                  'l': l,
                  'gf': gf,
                  'ga': ga,
                  'points': pts,
                };
                setState(() {
                  if (index == null) {
                    _standings.add(row);
                  } else {
                    _standings[index] = row;
                  }
                  _sortStandings();
                });
                await _saveTable();
                if (ctx.mounted) Navigator.of(ctx).pop();
              },
              child: const Text('Hifadhi'),
            ),
          ],
        ),
      ),
    );
    teamCtrl.dispose();
    playerCtrl.dispose();
    wCtrl.dispose();
    dCtrl.dispose();
    lCtrl.dispose();
    gfCtrl.dispose();
    gaCtrl.dispose();
    ptsCtrl.dispose();
  }

  Widget _buildLogoAvatar(String team, String logoUrl) {
    final resolved = LegaApiService.resolveMediaUrl(widget.serverOrigin, logoUrl);
    if (resolved.isNotEmpty) {
      return ClipRRect(
        borderRadius: BorderRadius.circular(8),
        child: Image.network(
          resolved,
          width: 34,
          height: 34,
          cacheWidth: 102,
          fit: BoxFit.contain,
          errorBuilder: (_, __, ___) => _fallbackShield(team),
        ),
      );
    }
    return _fallbackShield(team);
  }

  Widget _fallbackShield(String team) {
    final initials = team.trim().isEmpty
        ? 'FC'
        : team.trim().split(RegExp(r'\s+')).map((e) => e[0]).join('').toUpperCase();
    return Container(
      width: 34,
      height: 34,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: const Color(0xFF1D4ED8),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        initials.length > 3 ? initials.substring(0, 3) : initials,
        style: const TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: Colors.white),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text(
              'Fixtures & League Table',
              style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
            ),
            IconButton(
              tooltip: _adminUnlocked ? 'Admin Unlocked' : 'Unlock Admin Edit',
              onPressed: _adminUnlocked
                  ? () => setState(() => _adminUnlocked = false)
                  : _unlockAdminDialog,
              icon: Icon(
                _adminUnlocked ? Icons.lock_open : Icons.lock_outline,
                color: _adminUnlocked ? const Color(0xFF10B981) : Colors.amber,
              ),
            ),
          ],
        ),
        if (_adminUnlocked)
          Container(
            margin: const EdgeInsets.only(top: 10),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              color: const Color(0xFF1A153A),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: const Color(0xFF7C3AED).withAlpha(140)),
            ),
            child: Row(
              children: [
                const Icon(Icons.admin_panel_settings, color: Color(0xFF10B981), size: 18),
                const SizedBox(width: 8),
                const Expanded(
                  child: Text(
                    'Admin Mode imefunguka',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
                  ),
                ),
                ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF7C3AED),
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    minimumSize: Size.zero,
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  ),
                  onPressed: () {
                    Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => AiAssistantScreen(
                          serverOrigin: widget.serverOrigin,
                          mode: 'editor',
                        ),
                      ),
                    );
                  },
                  icon: const Icon(Icons.edit_note, size: 15),
                  label: const Text('Edita Maandishi', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                ),
              ],
            ),
          ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: _subTab == 0 ? const Color(0xFF2563EB) : const Color(0xFF0D1330),
                  foregroundColor: Colors.white,
                ),
                onPressed: () => setState(() => _subTab = 0),
                child: const Text('Fixtures'),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: _subTab == 1 ? const Color(0xFF7C3AED) : const Color(0xFF0D1330),
                  foregroundColor: Colors.white,
                ),
                onPressed: () => setState(() => _subTab = 1),
                child: const Text('League Table'),
              ),
            ),
          ],
        ),
        const SizedBox(height: 14),
        if (_subTab == 0) ...[
          ElevatedButton.icon(
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF2563EB),
              foregroundColor: Colors.white,
              minimumSize: const Size.fromHeight(44),
            ),
            onPressed: _openAddFixtureDialog,
            icon: const Icon(Icons.add),
            label: const Text('Ongeza Mechi (Fixture)'),
          ),
          const SizedBox(height: 12),
          if (_fixtures.isEmpty)
            const Padding(
              padding: EdgeInsets.all(24),
              child: Center(
                child: Text('Hakuna mechi zilizoongezwa bado.', style: TextStyle(color: Colors.white54)),
              ),
            )
          else
            ...List.generate(_fixtures.length, (i) {
              final f = _fixtures[i];
              final p1PhotoUrl = LegaApiService.resolveMediaUrl(widget.serverOrigin, f['p1Photo']?.toString() ?? '');
              final p2PhotoUrl = LegaApiService.resolveMediaUrl(widget.serverOrigin, f['p2Photo']?.toString() ?? '');
              final o1 = f['odds1']?.toString() ?? '';
              final oX = f['oddsX']?.toString() ?? '';
              final o2 = f['odds2']?.toString() ?? '';
              final hasOdds = o1.isNotEmpty || oX.isNotEmpty || o2.isNotEmpty;
              return Container(
                margin: const EdgeInsets.only(bottom: 10),
                decoration: BoxDecoration(
                  color: const Color(0xFF050918),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: const Color(0xFF3B82F6).withAlpha(90)),
                ),
                child: Column(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: const BoxDecoration(
                        gradient: LinearGradient(
                          colors: [Color(0xFF0A2B7A), Color(0xFF111834), Color(0xFF78350F)],
                          begin: Alignment.centerLeft,
                          end: Alignment.centerRight,
                        ),
                        borderRadius: BorderRadius.vertical(top: Radius.circular(15)),
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Expanded(
                            child: Column(
                              children: [
                                Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    if (p1PhotoUrl.isNotEmpty) ...[
                                      ClipOval(
                                        child: Image.network(
                                          p1PhotoUrl,
                                          width: 34,
                                          height: 34,
                                          cacheWidth: 102,
                                          fit: BoxFit.cover,
                                          alignment: Alignment.topCenter,
                                          errorBuilder: (_, __, ___) => const SizedBox.shrink(),
                                        ),
                                      ),
                                      const SizedBox(width: 4),
                                    ],
                                    _buildLogoAvatar(f['p1Team'].toString(), f['p1Logo']?.toString() ?? ''),
                                  ],
                                ),
                                const SizedBox(height: 4),
                                Text(f['p1Name'].toString(), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 12), overflow: TextOverflow.ellipsis),
                                Text(f['p1Team'].toString(), style: const TextStyle(color: Color(0xFFBFDBFE), fontSize: 10), overflow: TextOverflow.ellipsis),
                              ],
                            ),
                          ),
                          Column(
                            children: [
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                                decoration: BoxDecoration(
                                  color: Colors.black.withAlpha(140),
                                  borderRadius: BorderRadius.circular(10),
                                  border: Border.all(color: const Color(0xFFFBBF24).withAlpha(140)),
                                ),
                                child: const Text('VS', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15, color: Color(0xFFFDE68A))),
                              ),
                              const SizedBox(height: 3),
                              Text('${f['date']} · ${f['time']}', style: const TextStyle(color: Colors.white70, fontSize: 10)),
                            ],
                          ),
                          Expanded(
                            child: Column(
                              children: [
                                Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    _buildLogoAvatar(f['p2Team'].toString(), f['p2Logo']?.toString() ?? ''),
                                    if (p2PhotoUrl.isNotEmpty) ...[
                                      const SizedBox(width: 4),
                                      ClipOval(
                                        child: Image.network(
                                          p2PhotoUrl,
                                          width: 34,
                                          height: 34,
                                          cacheWidth: 102,
                                          fit: BoxFit.cover,
                                          alignment: Alignment.topCenter,
                                          errorBuilder: (_, __, ___) => const SizedBox.shrink(),
                                        ),
                                      ),
                                    ],
                                  ],
                                ),
                                const SizedBox(height: 4),
                                Text(f['p2Name'].toString(), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 12), overflow: TextOverflow.ellipsis),
                                Text(f['p2Team'].toString(), style: const TextStyle(color: Color(0xFFFDE68A), fontSize: 10), overflow: TextOverflow.ellipsis),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
                      child: Column(
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              const Text(
                                'ODDS (1 · X · 2)',
                                style: TextStyle(fontSize: 9, fontWeight: FontWeight.w900, letterSpacing: 0.7, color: Color(0xFFFCD34D)),
                              ),
                              if (_adminUnlocked)
                                InkWell(
                                  onTap: () => _openOddsDialog(i),
                                  child: const Text(
                                    'Panga Odds',
                                    style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: Color(0xFF93C5FD)),
                                  ),
                                )
                              else
                                Text(
                                  hasOdds ? 'Admin Set' : 'Inapangwa na Admin',
                                  style: const TextStyle(fontSize: 9, color: Colors.white54),
                                ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          Row(
                            children: [
                              Expanded(
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFF0D1536),
                                    borderRadius: BorderRadius.circular(8),
                                    border: Border.all(color: const Color(0xFF3B82F6).withAlpha(80)),
                                  ),
                                  child: Row(
                                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                    children: [
                                      const Text('1', style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: Color(0xFF93C5FD))),
                                      Text(o1.isEmpty ? '—' : o1, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w900)),
                                    ],
                                  ),
                                ),
                              ),
                              const SizedBox(width: 6),
                              Expanded(
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFF0D1536),
                                    borderRadius: BorderRadius.circular(8),
                                    border: Border.all(color: Colors.white24),
                                  ),
                                  child: Row(
                                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                    children: [
                                      const Text('X', style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: Colors.white70)),
                                      Text(oX.isEmpty ? '—' : oX, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w900)),
                                    ],
                                  ),
                                ),
                              ),
                              const SizedBox(width: 6),
                              Expanded(
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFF0D1536),
                                    borderRadius: BorderRadius.circular(8),
                                    border: Border.all(color: const Color(0xFF7C3AED).withAlpha(90)),
                                  ),
                                  child: Row(
                                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                    children: [
                                      const Text('2', style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: Color(0xFFC4B5FD))),
                                      Text(o2.isEmpty ? '—' : o2, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w900)),
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              );
            }),
        ] else ...[
          if (_adminUnlocked)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF10B981),
                  foregroundColor: Colors.black,
                  minimumSize: const Size.fromHeight(44),
                ),
                onPressed: () => _openRowEditor(),
                icon: const Icon(Icons.add),
                label: const Text('Ongeza Timu kwenye Jedwali', style: TextStyle(fontWeight: FontWeight.bold)),
              ),
            )
          else
            Container(
              margin: const EdgeInsets.only(bottom: 10),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: const Color(0xFF1A153A),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: const Color(0xFF7C3AED)),
              ),
              child: Row(
                children: [
                  const Expanded(
                    child: Text(
                      'Fungua Admin Mode ili kuongeza au kuhariri jedwali la ligi.',
                      style: TextStyle(fontSize: 12),
                    ),
                  ),
                  TextButton(
                    onPressed: _unlockAdminDialog,
                    child: const Text('Unlock'),
                  ),
                ],
              ),
            ),
          Container(
            decoration: BoxDecoration(
              color: const Color(0xFF0D1330),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: const Color(0xFF2563EB).withAlpha(55)),
            ),
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: DataTable(
                columnSpacing: 14,
                columns: [
                  const DataColumn(label: Text('#')),
                  const DataColumn(label: Text('Timu')),
                  const DataColumn(label: Text('P')),
                  const DataColumn(label: Text('W')),
                  const DataColumn(label: Text('D')),
                  const DataColumn(label: Text('L')),
                  const DataColumn(label: Text('GD')),
                  const DataColumn(label: Text('PTS')),
                  if (_adminUnlocked) const DataColumn(label: Text('Edit')),
                ],
                rows: List.generate(_standings.length, (i) {
                  final row = _standings[i];
                  final gd = ((row['gf'] ?? 0) as int) - ((row['ga'] ?? 0) as int);
                  return DataRow(
                    cells: [
                      DataCell(Text('${i + 1}')),
                      DataCell(
                        Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            _buildLogoAvatar(row['team'].toString(), row['logo']?.toString() ?? ''),
                            const SizedBox(width: 8),
                            Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(row['team'].toString(), style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12)),
                                Text(row['player'].toString(), style: const TextStyle(color: Colors.white54, fontSize: 10)),
                              ],
                            ),
                          ],
                        ),
                      ),
                      DataCell(Text('${row['p'] ?? 0}')),
                      DataCell(Text('${row['w'] ?? 0}')),
                      DataCell(Text('${row['d'] ?? 0}')),
                      DataCell(Text('${row['l'] ?? 0}')),
                      DataCell(Text(gd > 0 ? '+$gd' : '$gd')),
                      DataCell(
                        Text(
                          '${row['points'] ?? 0}',
                          style: const TextStyle(fontWeight: FontWeight.bold, color: Color(0xFFFCD34D)),
                        ),
                      ),
                      if (_adminUnlocked)
                        DataCell(
                          IconButton(
                            icon: const Icon(Icons.edit, size: 18, color: Color(0xFF60A5FA)),
                            onPressed: () => _openRowEditor(index: i),
                          ),
                        ),
                    ],
                  );
                }),
              ),
            ),
          ),
        ],
      ],
    );
  }
}
