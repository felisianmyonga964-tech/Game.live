import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'api_service.dart';

class OddsScreen extends StatefulWidget {
  final String serverOrigin;
  const OddsScreen({super.key, required this.serverOrigin});

  @override
  State<OddsScreen> createState() => _OddsScreenState();
}

class _OddsScreenState extends State<OddsScreen> {
  static const _fixturesKey = 'lega_mobile_fixtures_v1';
  List<Map<String, dynamic>> _fixtures = [];
  bool _adminUnlocked = false;

  @override
  void initState() {
    super.initState();
    _loadFixtures();
  }

  Future<void> _loadFixtures() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_fixturesKey);
    if (mounted) {
      setState(() {
        if (raw != null && raw.isNotEmpty) {
          _fixtures = (jsonDecode(raw) as List<dynamic>)
              .map((e) => Map<String, dynamic>.from(e as Map))
              .toList();
        } else {
          _fixtures = [];
        }
      });
    }
  }

  Future<void> _saveFixtures() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_fixturesKey, jsonEncode(_fixtures));
  }

  Future<void> _unlockAdminDialog() async {
    bool configured = true;
    try {
      final status = await LegaApiService.checkAdminStatus(widget.serverOrigin);
      configured = status['configured'] == true;
    } catch (_) {
      // Fallback to verify prompt
    }
    if (!mounted) return;
    final ctrl = TextEditingController();
    String? errMsg;
    bool busy = false;

    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          backgroundColor: const Color(0xFF0D1330),
          title: Text(configured ? 'Fungua Admin Odds' : 'Weka Admin Passcode'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text(
                'Admin pekee ndiye anayeweza kupanga au kubadilisha odds za mechi.',
                style: TextStyle(fontSize: 12, color: Colors.white70),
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
            TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Funga')),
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
                        if (mounted) setState(() => _adminUnlocked = true);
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
        ),
      ),
    );
    ctrl.dispose();
  }

  Future<void> _openOddsEditor(int index) async {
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
                      decoration: const InputDecoration(labelText: '1', hintText: '1.85', border: OutlineInputBorder()),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: oXCtrl,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: const InputDecoration(labelText: 'X', hintText: '3.20', border: OutlineInputBorder()),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: o2Ctrl,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: const InputDecoration(labelText: '2', hintText: '2.40', border: OutlineInputBorder()),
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

  Widget _oddBox(String label, String val, Color labelColor, Color borderColor) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
        decoration: BoxDecoration(
          color: const Color(0xFF070B1E),
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: borderColor),
        ),
        child: Column(
          children: [
            Text(label, style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: labelColor)),
            const SizedBox(height: 2),
            Text(
              val.isEmpty ? '—' : val,
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w900, color: Colors.white),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return RefreshIndicator(
      onRefresh: _loadFixtures,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Row(
                children: [
                  Icon(Icons.trending_up, color: Color(0xFFFBBF24), size: 24),
                  SizedBox(width: 8),
                  Text('Match Day Odds', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
                ],
              ),
              IconButton(
                tooltip: _adminUnlocked ? 'Funga Admin Odds' : 'Fungua Admin Odds',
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
          const Text(
            'Odds za mechi (1 · X · 2) — zinapangwa na Admin pekee.',
            style: TextStyle(fontSize: 12, color: Colors.white60),
          ),
          const SizedBox(height: 14),
          if (_fixtures.isEmpty)
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: const Color(0xFF0D1330),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: const Color(0xFFFBBF24).withAlpha(80)),
              ),
              child: Column(
                children: [
                  const Icon(Icons.trending_up, color: Color(0xFFFBBF24), size: 36),
                  const SizedBox(height: 8),
                  const Text(
                    'Hakuna mechi zilizoongezwa bado',
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 4),
                  const Text(
                    'Ongeza mechi kwenye Fixtures kisha Admin atapanga odds (1 · X · 2) hapa.',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 12, color: Colors.white60),
                  ),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      _oddBox('1', '', const Color(0xFF93C5FD), const Color(0xFF3B82F6).withAlpha(90)),
                      const SizedBox(width: 8),
                      _oddBox('X', '', Colors.white70, Colors.white30),
                      const SizedBox(width: 8),
                      _oddBox('2', '', const Color(0xFFC4B5FD), const Color(0xFF7C3AED).withAlpha(100)),
                    ],
                  ),
                ],
              ),
            )
          else
            ...List.generate(_fixtures.length, (i) {
              final f = _fixtures[i];
              final o1 = f['odds1']?.toString() ?? '';
              final oX = f['oddsX']?.toString() ?? '';
              final o2 = f['odds2']?.toString() ?? '';
              return Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: const Color(0xFF0D1330),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: const Color(0xFF3B82F6).withAlpha(80)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Text(
                            '${f['p1Name']} (${f['p1Team']}) vs ${f['p2Name']} (${f['p2Team']})',
                            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        if (_adminUnlocked)
                          TextButton(
                            onPressed: () => _openOddsEditor(i),
                            child: const Text('Panga Odds', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                          ),
                      ],
                    ),
                    Text(
                      '${f['date'] ?? ''} · ${f['time'] ?? ''}',
                      style: const TextStyle(fontSize: 10, color: Colors.white60),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        _oddBox('1', o1, const Color(0xFF93C5FD), const Color(0xFF3B82F6).withAlpha(90)),
                        const SizedBox(width: 8),
                        _oddBox('X', oX, Colors.white70, Colors.white30),
                        const SizedBox(width: 8),
                        _oddBox('2', o2, const Color(0xFFC4B5FD), const Color(0xFF7C3AED).withAlpha(100)),
                      ],
                    ),
                  ],
                ),
              );
            }),
        ],
      ),
    );
  }
}
