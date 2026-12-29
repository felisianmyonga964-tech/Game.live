import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_foreground_task/flutter_foreground_task.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'ai_screen.dart';
import 'api_service.dart';
import 'league_screen.dart';
import 'live_screen.dart';
import 'odds_screen.dart';
import 'posts_screen.dart';
import 'profile_screen.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  PaintingBinding.instance.imageCache.maximumSize = 50;
  PaintingBinding.instance.imageCache.maximumSizeBytes = 32 * 1024 * 1024;
  FlutterForegroundTask.initCommunicationPort();
  runApp(const LegaGamingLiveApp());
}

class LegaGamingLiveApp extends StatelessWidget {
  const LegaGamingLiveApp({super.key});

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
        appBarTheme: const AppBarTheme(
          backgroundColor: Color(0xFF080D24),
          elevation: 0,
        ),
      ),
      home: const LegaShellPage(),
    );
  }
}

class LegaShellPage extends StatefulWidget {
  const LegaShellPage({super.key});

  @override
  State<LegaShellPage> createState() => _LegaShellPageState();
}

class _LegaShellPageState extends State<LegaShellPage> {
  int _tabIndex = 0;
  int _liveInitialMode = 1; // 0 = Watch, 1 = Go Live

  String _serverOrigin = kDefaultServerOrigin;
  String _playerName = 'Lega Pro Player';
  String _username = 'legaplayer';
  String _bio = 'Competitive football gamer on LEGA GAMING LIVE.';
  String _favoriteGame = 'FC Mobile';
  String _photoUrl = '';

  List<Map<String, dynamic>> _activeRooms = [];
  List<Map<String, dynamic>> _matchDayFixtures = [];
  int _matchDayIdx = 0;
  bool _matchDayAuto = true;
  Timer? _matchDayTimer;

  @override
  void initState() {
    super.initState();
    _loadProfile();
    _loadActiveRooms();
    _loadMatchDayFixtures();
    _startMatchDayTimer();
  }

  void _startMatchDayTimer() {
    _matchDayTimer?.cancel();
    _matchDayTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!_matchDayAuto || _matchDayFixtures.length <= 1 || !mounted) return;
      setState(() {
        _matchDayIdx = (_matchDayIdx + 1) % _matchDayFixtures.length;
      });
    });
  }

  Future<void> _loadMatchDayFixtures() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString('lega_mobile_fixtures_v1');
    if (raw != null && raw.isNotEmpty && mounted) {
      final list = (jsonDecode(raw) as List<dynamic>)
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();
      setState(() {
        _matchDayFixtures = list;
        if (_matchDayIdx >= list.length) _matchDayIdx = 0;
      });
    }
  }

  @override
  void dispose() {
    _matchDayTimer?.cancel();
    super.dispose();
  }

  Future<void> _loadProfile() async {
    final prefs = await SharedPreferences.getInstance();
    if (!mounted) return;
    setState(() {
      _serverOrigin = prefs.getString('lega_server_origin') ?? kDefaultServerOrigin;
      _playerName = prefs.getString('lega_player_name') ?? 'Lega Pro Player';
      _username = prefs.getString('lega_username') ?? 'legaplayer';
      _bio = prefs.getString('lega_bio') ?? 'Competitive football gamer on LEGA GAMING LIVE.';
      _favoriteGame = prefs.getString('lega_fav_game') ?? 'FC Mobile';
      _photoUrl = prefs.getString('lega_photo_url') ?? '';
    });
  }

  Future<void> _loadActiveRooms() async {
    final rooms = await LegaApiService.fetchActiveRooms(_serverOrigin);
    if (mounted) {
      setState(() => _activeRooms = rooms);
    }
  }

  Future<void> _saveProfile({
    required String serverOrigin,
    required String playerName,
    required String username,
    required String bio,
    required String favoriteGame,
    required String photoUrl,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('lega_server_origin', serverOrigin);
    await prefs.setString('lega_player_name', playerName);
    await prefs.setString('lega_username', username);
    await prefs.setString('lega_bio', bio);
    await prefs.setString('lega_fav_game', favoriteGame);
    await prefs.setString('lega_photo_url', photoUrl);
    if (mounted) {
      setState(() {
        _serverOrigin = serverOrigin;
        _playerName = playerName;
        _username = username;
        _bio = bio;
        _favoriteGame = favoriteGame;
        _photoUrl = photoUrl;
      });
      _loadActiveRooms();
    }
  }

  Widget _buildMatchDayLogo(String team, String logoUrl) {
    final resolved = LegaApiService.resolveMediaUrl(_serverOrigin, logoUrl);
    if (resolved.isNotEmpty) {
      return ClipRRect(
        borderRadius: BorderRadius.circular(12),
        child: Image.network(
          resolved,
          width: 54,
          height: 54,
          cacheWidth: 162,
          fit: BoxFit.contain,
          errorBuilder: (_, __, ___) => _fallbackMatchLogo(team),
        ),
      );
    }
    return _fallbackMatchLogo(team);
  }

  Widget _fallbackMatchLogo(String team) {
    final initials = team.trim().isEmpty
        ? 'FC'
        : team.trim().split(RegExp(r'\s+')).map((e) => e[0]).join('').toUpperCase();
    return Container(
      width: 54,
      height: 54,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        gradient: const LinearGradient(colors: [Color(0xFF2563EB), Color(0xFF7C3AED)]),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Text(
        initials.length > 3 ? initials.substring(0, 3) : initials,
        style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: Colors.white),
      ),
    );
  }

  Widget _buildPosterWatermark(String team, String logoUrl) {
    final resolved = LegaApiService.resolveMediaUrl(_serverOrigin, logoUrl);
    if (resolved.isNotEmpty) {
      return Opacity(
        opacity: 0.22,
        child: Image.network(
          resolved,
          width: 118,
          height: 118,
          cacheWidth: 256,
          fit: BoxFit.contain,
          errorBuilder: (_, __, ___) => _watermarkText(team),
        ),
      );
    }
    return _watermarkText(team);
  }

  Widget _watermarkText(String team) {
    final initials = team.trim().isEmpty
        ? 'FC'
        : team.trim().split(RegExp(r'\s+')).map((e) => e[0]).join('').toUpperCase();
    return Opacity(
      opacity: 0.14,
      child: Text(
        initials.length > 3 ? initials.substring(0, 3) : initials,
        style: const TextStyle(fontSize: 64, fontWeight: FontWeight.w900, color: Colors.white),
      ),
    );
  }

  Widget _buildPlayerPortrait(String photoUrl, String name, Color accentColor) {
    final resolved = LegaApiService.resolveMediaUrl(_serverOrigin, photoUrl);
    if (resolved.isNotEmpty) {
      return Image.network(
        resolved,
        cacheWidth: 320,
        fit: BoxFit.cover,
        alignment: Alignment.topCenter,
        errorBuilder: (_, __, ___) => _fallbackPortrait(name, accentColor),
      );
    }
    return _fallbackPortrait(name, accentColor);
  }

  Widget _fallbackPortrait(String name, Color accentColor) {
    return Container(
      alignment: Alignment.center,
      decoration: BoxDecoration(
        gradient: RadialGradient(
          colors: [accentColor.withAlpha(110), Colors.transparent],
          radius: 0.8,
        ),
      ),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(Icons.person, size: 70, color: Colors.white.withAlpha(190)),
          const SizedBox(height: 2),
          Text(
            name.trim().isEmpty ? 'PLAYER' : name.trim().toUpperCase(),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: Colors.white.withAlpha(200)),
          ),
        ],
      ),
    );
  }

  Widget _buildCrestMedallion(String team, String logoUrl, Color ringColor) {
    final resolved = LegaApiService.resolveMediaUrl(_serverOrigin, logoUrl);
    return Container(
      width: 48,
      height: 48,
      padding: const EdgeInsets.all(2),
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: Colors.white,
        border: Border.all(color: ringColor, width: 2),
        boxShadow: [
          BoxShadow(color: Colors.black.withAlpha(150), blurRadius: 8, offset: const Offset(0, 3)),
        ],
      ),
      child: ClipOval(
        child: Container(
          color: const Color(0xFF0A1228),
          alignment: Alignment.center,
          child: resolved.isNotEmpty
              ? Image.network(
                  resolved,
                  width: 42,
                  height: 42,
                  cacheWidth: 128,
                  fit: BoxFit.contain,
                  errorBuilder: (_, __, ___) => _fallbackMatchLogo(team),
                )
              : _fallbackMatchLogo(team),
        ),
      ),
    );
  }

  Widget _buildCenterGoldenTrophy() {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 46,
          height: 46,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            gradient: const RadialGradient(
              colors: [Color(0xFFFEF08A), Color(0xFFF59E0B), Color(0xFF78350F)],
              center: Alignment(-0.3, -0.3),
            ),
            border: Border.all(color: const Color(0xFFFDE68A), width: 1.5),
            boxShadow: [
              BoxShadow(color: const Color(0xFFF59E0B).withAlpha(140), blurRadius: 14),
            ],
          ),
          child: const Icon(Icons.sports_soccer, color: Color(0xFF3F2305), size: 30),
        ),
        Container(
          width: 24,
          height: 38,
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              colors: [Color(0xFF94A3B8), Color(0xFFF8FAFC), Color(0xFF475569)],
              begin: Alignment.centerLeft,
              end: Alignment.centerRight,
            ),
            borderRadius: BorderRadius.vertical(top: Radius.circular(4), bottom: Radius.circular(8)),
          ),
        ),
      ],
    );
  }

  Widget _buildMatchDayBoard() {
    final current = _matchDayFixtures.isNotEmpty ? _matchDayFixtures[_matchDayIdx] : null;
    final samplePosterUrl = LegaApiService.resolveMediaUrl(
      _serverOrigin,
      '/assets/aistudio/images__15__a8aa203d.jpeg',
    );
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: const Color(0xFF070B1E).withAlpha(230),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFF3B82F6).withAlpha(85)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                _matchDayFixtures.isEmpty
                    ? 'Match Day Board'
                    : 'Match Day Board (${_matchDayIdx + 1}/${_matchDayFixtures.length})',
                style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
              ),
              if (_matchDayFixtures.length > 1)
                InkWell(
                  onTap: () => setState(() => _matchDayAuto = !_matchDayAuto),
                  borderRadius: BorderRadius.circular(8),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(
                      color: const Color(0xFF0D1536),
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: const Color(0xFF3B82F6).withAlpha(70)),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(_matchDayAuto ? Icons.pause : Icons.play_arrow, size: 13, color: const Color(0xFF93C5FD)),
                        const SizedBox(width: 4),
                        Text(
                          _matchDayAuto ? '1s' : 'Paused',
                          style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFFBFDBFE)),
                        ),
                      ],
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 10),
          if (current == null)
            ClipRRect(
              borderRadius: BorderRadius.circular(14),
              child: SizedBox(
                height: 168,
                width: double.infinity,
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    if (samplePosterUrl.isNotEmpty)
                      Image.network(
                        samplePosterUrl,
                        cacheWidth: 640,
                        fit: BoxFit.cover,
                        errorBuilder: (_, __, ___) => Container(color: const Color(0xFF0D1536)),
                      )
                    else
                      Container(color: const Color(0xFF0D1536)),
                    Container(
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          colors: [Colors.black.withAlpha(75), Colors.black.withAlpha(210)],
                          begin: Alignment.topCenter,
                          end: Alignment.bottomCenter,
                        ),
                      ),
                    ),
                    Positioned(
                      top: 8,
                      left: 8,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: Colors.black.withAlpha(180),
                          borderRadius: BorderRadius.circular(6),
                          border: Border.all(color: const Color(0xFFFBBF24).withAlpha(140)),
                        ),
                        child: const Text(
                          'Mfano wa Poster',
                          style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: Color(0xFFFDE68A)),
                        ),
                      ),
                    ),
                    Positioned(
                      left: 10,
                      right: 10,
                      bottom: 10,
                      child: Row(
                        children: [
                          const Expanded(
                            child: Text(
                              'Ongeza mechi + picha na logo kwenye Fixtures ili zibadilike kila sekunde.',
                              style: TextStyle(fontSize: 11, color: Colors.white, fontWeight: FontWeight.w600),
                            ),
                          ),
                          const SizedBox(width: 8),
                          ElevatedButton(
                            style: ElevatedButton.styleFrom(
                              backgroundColor: const Color(0xFF2563EB),
                              foregroundColor: Colors.white,
                              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                              minimumSize: Size.zero,
                              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                            ),
                            onPressed: () => setState(() => _tabIndex = 2),
                            child: const Text('Ongeza', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            )
          else
            InkWell(
              onTap: () => setState(() => _tabIndex = 2),
              borderRadius: BorderRadius.circular(14),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(14),
                child: Container(
                  height: 196,
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(
                      colors: [Color(0xFF0B2E8A), Color(0xFF1D4ED8), Color(0xFFCA8A04), Color(0xFF15803D)],
                      stops: [0.0, 0.45, 0.55, 1.0],
                      begin: Alignment.centerLeft,
                      end: Alignment.centerRight,
                    ),
                    border: Border.all(color: const Color(0xFFFDE68A).withAlpha(110)),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Stack(
                    children: [
                      // Center stadium flare glow
                      Positioned.fill(
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            gradient: RadialGradient(
                              colors: [Colors.white.withAlpha(80), Colors.transparent],
                              radius: 0.55,
                            ),
                          ),
                        ),
                      ),
                      // Left & Right giant faded watermarks
                      Positioned(
                        left: -26,
                        top: 22,
                        child: _buildPosterWatermark(
                          current['p1Team']?.toString() ?? 'FC',
                          current['p1Logo']?.toString() ?? '',
                        ),
                      ),
                      Positioned(
                        right: -26,
                        top: 22,
                        child: _buildPosterWatermark(
                          current['p2Team']?.toString() ?? 'FC',
                          current['p2Logo']?.toString() ?? '',
                        ),
                      ),
                      // Player 1 & Player 2 Portraits
                      Positioned(
                        left: 0,
                        top: 26,
                        bottom: 42,
                        width: 145,
                        child: _buildPlayerPortrait(
                          current['p1Photo']?.toString() ?? '',
                          current['p1Name']?.toString() ?? 'Player 1',
                          const Color(0xFF3B82F6),
                        ),
                      ),
                      Positioned(
                        right: 0,
                        top: 26,
                        bottom: 42,
                        width: 145,
                        child: _buildPlayerPortrait(
                          current['p2Photo']?.toString() ?? '',
                          current['p2Name']?.toString() ?? 'Player 2',
                          const Color(0xFFFACC15),
                        ),
                      ),
                      // Bottom vignette for crisp readable footer
                      Positioned(
                        left: 0,
                        right: 0,
                        bottom: 0,
                        height: 68,
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            gradient: LinearGradient(
                              colors: [Colors.transparent, Colors.black.withAlpha(235)],
                              begin: Alignment.topCenter,
                              end: Alignment.bottomCenter,
                            ),
                          ),
                        ),
                      ),
                      // Center golden trophy
                      Align(
                        alignment: const Alignment(0, 0.25),
                        child: _buildCenterGoldenTrophy(),
                      ),
                      // Overlapping circular club crest medallions
                      Align(
                        alignment: const Alignment(-0.24, 0.42),
                        child: _buildCrestMedallion(
                          current['p1Team']?.toString() ?? 'FC',
                          current['p1Logo']?.toString() ?? '',
                          const Color(0xFF60A5FA),
                        ),
                      ),
                      Align(
                        alignment: const Alignment(0.24, 0.42),
                        child: _buildCrestMedallion(
                          current['p2Team']?.toString() ?? 'FC',
                          current['p2Logo']?.toString() ?? '',
                          const Color(0xFFFDE047),
                        ),
                      ),
                      // Top bar: MATCH DAY + VS + date/time
                      Positioned(
                        top: 8,
                        left: 8,
                        right: 8,
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                              decoration: BoxDecoration(
                                color: Colors.black.withAlpha(170),
                                borderRadius: BorderRadius.circular(5),
                                border: Border.all(color: Colors.white.withAlpha(60)),
                              ),
                              child: const Text(
                                'MATCH DAY',
                                style: TextStyle(fontSize: 9, fontWeight: FontWeight.w900, letterSpacing: 0.6),
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 2),
                              decoration: BoxDecoration(
                                color: const Color(0xFF0F172A).withAlpha(220),
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(color: const Color(0xFFFBBF24).withAlpha(150)),
                              ),
                              child: const Text(
                                'VS',
                                style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: Color(0xFFFDE68A)),
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
                              decoration: BoxDecoration(
                                color: Colors.black.withAlpha(170),
                                borderRadius: BorderRadius.circular(5),
                              ),
                              child: Text(
                                '${current['date'] ?? ''} · ${current['time'] ?? ''}',
                                style: const TextStyle(fontSize: 9, color: Colors.white),
                              ),
                            ),
                          ],
                        ),
                      ),
                      // Bottom names bar
                      Positioned(
                        left: 10,
                        right: 10,
                        bottom: 8,
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    current['p1Name']?.toString() ?? 'Player 1',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w900, color: Colors.white),
                                  ),
                                  Text(
                                    current['p1Team']?.toString() ?? '',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontSize: 10, color: Color(0xFF93C5FD), fontWeight: FontWeight.w600),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 24),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.end,
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    current['p2Name']?.toString() ?? 'Player 2',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w900, color: Colors.white),
                                  ),
                                  Text(
                                    current['p2Team']?.toString() ?? '',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontSize: 10, color: Color(0xFFFDE047), fontWeight: FontWeight.w600),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          const SizedBox(height: 8),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            decoration: BoxDecoration(
              color: const Color(0xFF050918),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: const Color(0xFFFBBF24).withAlpha(90)),
            ),
            child: Column(
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text(
                      'ODDS (1 · X · 2)',
                      style: TextStyle(fontSize: 10, fontWeight: FontWeight.w900, letterSpacing: 0.7, color: Color(0xFFFCD34D)),
                    ),
                    Text(
                      (current != null &&
                              ((current['odds1']?.toString().isNotEmpty ?? false) ||
                                  (current['oddsX']?.toString().isNotEmpty ?? false) ||
                                  (current['odds2']?.toString().isNotEmpty ?? false)))
                          ? 'Admin Set'
                          : 'Inapangwa na Admin',
                      style: const TextStyle(fontSize: 9, color: Colors.white70),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Expanded(
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 7),
                        decoration: BoxDecoration(
                          color: const Color(0xFF0D1536),
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: const Color(0xFF3B82F6).withAlpha(95)),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            const Text('1', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Color(0xFF93C5FD))),
                            Text(
                              (current != null && (current['odds1']?.toString().isNotEmpty ?? false))
                                  ? current['odds1'].toString()
                                  : '—',
                              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w900),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 7),
                        decoration: BoxDecoration(
                          color: const Color(0xFF0D1536),
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: Colors.white30),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            const Text('X', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Colors.white70)),
                            Text(
                              (current != null && (current['oddsX']?.toString().isNotEmpty ?? false))
                                  ? current['oddsX'].toString()
                                  : '—',
                              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w900),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 7),
                        decoration: BoxDecoration(
                          color: const Color(0xFF0D1536),
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: const Color(0xFF7C3AED).withAlpha(105)),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            const Text('2', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Color(0xFFC4B5FD))),
                            Text(
                              (current != null && (current['odds2']?.toString().isNotEmpty ?? false))
                                  ? current['odds2'].toString()
                                  : '—',
                              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w900),
                            ),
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
  }

  Widget _buildLiveMatchStage() {
    final room = _activeRooms.isNotEmpty ? _activeRooms.first : null;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: const Color(0xFF070B1E).withAlpha(230),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: room != null
              ? const Color(0xFFEF4444).withAlpha(140)
              : const Color(0xFF3B82F6).withAlpha(85),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Row(
                children: [
                  const Text(
                    'Live Match Stage',
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                    decoration: BoxDecoration(
                      color: room != null ? const Color(0xFFDC2626) : const Color(0xFF1E293B),
                      borderRadius: BorderRadius.circular(5),
                    ),
                    child: Text(
                      room != null ? 'LIVE · ${_activeRooms.length}' : 'Waiting',
                      style: const TextStyle(fontSize: 9, fontWeight: FontWeight.bold, color: Colors.white),
                    ),
                  ),
                ],
              ),
              InkWell(
                onTap: _loadActiveRooms,
                child: const Icon(Icons.refresh, size: 18, color: Color(0xFF93C5FD)),
              ),
            ],
          ),
          const SizedBox(height: 10),
          if (room != null)
            InkWell(
              onTap: () {
                setState(() {
                  _liveInitialMode = 0;
                  _tabIndex = 1;
                });
              },
              borderRadius: BorderRadius.circular(14),
              child: Container(
                width: double.infinity,
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  gradient: const LinearGradient(
                    colors: [Color(0xFF1E1B4B), Color(0xFF0E1A42)],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: Colors.redAccent.withAlpha(110)),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 48,
                      height: 48,
                      decoration: const BoxDecoration(
                        color: Color(0xFFDC2626),
                        shape: BoxShape.circle,
                      ),
                      child: const Icon(Icons.play_arrow, color: Colors.white, size: 28),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            room['title']?.toString() ?? 'Live Match',
                            style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800),
                            overflow: TextOverflow.ellipsis,
                          ),
                          const SizedBox(height: 2),
                          Text(
                            '${room['hostName']} · ${room['game']} · ${room['viewerCount'] ?? 0} watching',
                            style: const TextStyle(fontSize: 11, color: Colors.white70),
                            overflow: TextOverflow.ellipsis,
                          ),
                          const SizedBox(height: 4),
                          const Text(
                            'Bonyeza kutazama mechi LIVE',
                            style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Color(0xFFFCA5A5)),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            )
          else
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 12),
              decoration: BoxDecoration(
                color: const Color(0xFF0A1130),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: const Color(0xFF3B82F6).withAlpha(60)),
              ),
              child: const Column(
                children: [
                  Icon(Icons.live_tv_outlined, color: Color(0xFF60A5FA), size: 30),
                  SizedBox(height: 6),
                  Text(
                    'Sehemu ya Mechi LIVE',
                    style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold),
                  ),
                  SizedBox(height: 3),
                  Text(
                    'Wachezaji wakishaconnect LIVE, mechi itaonekana hapa juu moja kwa moja.',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 11, color: Colors.white60),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildHome() {
    return RefreshIndicator(
      onRefresh: () async {
        await _loadActiveRooms();
        await _loadMatchDayFixtures();
      },
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                colors: [Color(0xFF172554), Color(0xFF312E81), Color(0xFF0D1330)],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              borderRadius: BorderRadius.circular(24),
              border: Border.all(color: const Color(0xFF3B82F6).withAlpha(90)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'LEGA GAMING LIVE',
                  style: TextStyle(fontSize: 25, fontWeight: FontWeight.w900, letterSpacing: 0.7),
                ),
                const SizedBox(height: 4),
                const Text(
                  'Play · Watch · Share · Compete',
                  style: TextStyle(fontSize: 12, color: Colors.white70),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: const Color(0xFFDC2626),
                          foregroundColor: Colors.white,
                          minimumSize: const Size.fromHeight(44),
                        ),
                        onPressed: () {
                          setState(() {
                            _liveInitialMode = 1;
                            _tabIndex = 1;
                          });
                        },
                        icon: const Icon(Icons.screen_share, size: 17),
                        label: const Text('Go Live'),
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
                        onPressed: () {
                          setState(() {
                            _liveInitialMode = 0;
                            _tabIndex = 1;
                          });
                        },
                        icon: const Icon(Icons.live_tv, size: 17),
                        label: const Text('Watch Live'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                _buildMatchDayBoard(),
                const SizedBox(height: 12),
                _buildLiveMatchStage(),
              ],
            ),
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: _quickCard(
                  icon: Icons.calendar_today,
                  color: const Color(0xFF60A5FA),
                  title: 'Fixtures',
                  subtitle: 'Ratiba & Logo',
                  onTap: () => setState(() => _tabIndex = 2),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _quickCard(
                  icon: Icons.emoji_events,
                  color: const Color(0xFFFBBF24),
                  title: 'Post',
                  subtitle: 'Highlights & Picha',
                  onTap: () => setState(() => _tabIndex = 4),
                ),
              ),
            ],
          ),
          const SizedBox(height: 20),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text(
                'Live Now',
                style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800),
              ),
              TextButton(
                onPressed: _loadActiveRooms,
                child: const Text('Refresh'),
              ),
            ],
          ),
          if (_activeRooms.isEmpty)
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: const Color(0xFF0D1330),
                borderRadius: BorderRadius.circular(16),
              ),
              child: const Center(
                child: Text(
                  'Hakuna live stream inayoendelea sasa. Kuwa wa kwanza kubonyeza Go Live!',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Colors.white60, fontSize: 13),
                ),
              ),
            )
          else
            ..._activeRooms.map((r) {
              return Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: const Color(0xFF0D1330),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: Colors.redAccent.withAlpha(90)),
                ),
                child: Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: const Color(0xFFDC2626),
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: const Text('LIVE', style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold)),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(r['title']?.toString() ?? 'Match Live', style: const TextStyle(fontWeight: FontWeight.bold)),
                          Text(
                            '${r['hostName']} · ${r['game']} · ${r['viewerCount'] ?? 0} watching',
                            style: const TextStyle(fontSize: 11, color: Colors.white60),
                          ),
                        ],
                      ),
                    ),
                    TextButton(
                      onPressed: () {
                        setState(() {
                          _liveInitialMode = 0;
                          _tabIndex = 1;
                        });
                      },
                      child: const Text('Watch'),
                    ),
                  ],
                ),
              );
            }),
        ],
      ),
    );
  }

  Widget _quickCard({
    required IconData icon,
    required Color color,
    required String title,
    required String subtitle,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(18),
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: const Color(0xFF0D1330),
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: const Color(0xFF2563EB).withAlpha(60)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, color: color, size: 26),
            const SizedBox(height: 10),
            Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
            Text(subtitle, style: const TextStyle(fontSize: 11, color: Colors.white60)),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final pages = [
      _buildHome(),
      LiveScreen(
        key: ValueKey('live_$_liveInitialMode'),
        serverOrigin: _serverOrigin,
        playerName: _playerName,
        playerPhoto: _photoUrl,
        initialMode: _liveInitialMode,
      ),
      LeagueScreen(serverOrigin: _serverOrigin),
      OddsScreen(serverOrigin: _serverOrigin),
      PostsScreen(
        serverOrigin: _serverOrigin,
        playerName: _playerName,
        playerPhoto: _photoUrl,
      ),
      ProfileScreen(
        serverOrigin: _serverOrigin,
        playerName: _playerName,
        username: _username,
        bio: _bio,
        favoriteGame: _favoriteGame,
        photoUrl: _photoUrl,
        onSaveProfile: _saveProfile,
      ),
    ];

    return Scaffold(
      appBar: AppBar(
        title: const Row(
          children: [
            Icon(Icons.sports_esports, color: Color(0xFF60A5FA)),
            SizedBox(width: 8),
            Text(
              'LEGA LIVE',
              style: TextStyle(fontWeight: FontWeight.w900, letterSpacing: 1),
            ),
          ],
        ),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 10),
            child: TextButton.icon(
              style: TextButton.styleFrom(
                backgroundColor: const Color(0xFF0D1330),
                foregroundColor: const Color(0xFFC4B5FD),
                side: BorderSide(color: const Color(0xFF7C3AED).withAlpha(110)),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              ),
              onPressed: () {
                Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => AiAssistantScreen(
                      serverOrigin: _serverOrigin,
                      mode: 'chat',
                    ),
                  ),
                );
              },
              icon: const Icon(Icons.auto_awesome, size: 16),
              label: const Text('AI Chat', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12)),
            ),
          ),
        ],
      ),
      body: pages[_tabIndex],
      bottomNavigationBar: BottomNavigationBar(
        backgroundColor: const Color(0xFF080D24),
        type: BottomNavigationBarType.fixed,
        selectedItemColor: const Color(0xFF60A5FA),
        unselectedItemColor: Colors.white60,
        selectedFontSize: 10,
        unselectedFontSize: 10,
        currentIndex: _tabIndex,
        onTap: (idx) {
          setState(() => _tabIndex = idx);
          if (idx == 0) {
            _loadMatchDayFixtures();
            _loadActiveRooms();
          }
        },
        items: const [
          BottomNavigationBarItem(icon: Icon(Icons.home_outlined), activeIcon: Icon(Icons.home), label: 'Home'),
          BottomNavigationBarItem(icon: Icon(Icons.podcasts_outlined), activeIcon: Icon(Icons.podcasts, color: Colors.redAccent), label: 'LIVE'),
          BottomNavigationBarItem(icon: Icon(Icons.calendar_today_outlined), activeIcon: Icon(Icons.calendar_today), label: 'Fixtures'),
          BottomNavigationBarItem(icon: Icon(Icons.trending_up), activeIcon: Icon(Icons.trending_up, color: Color(0xFFFBBF24)), label: 'Odds'),
          BottomNavigationBarItem(icon: Icon(Icons.add_box_outlined), activeIcon: Icon(Icons.add_box), label: 'Post'),
          BottomNavigationBarItem(icon: Icon(Icons.person_outline), activeIcon: Icon(Icons.person), label: 'Profile'),
        ],
      ),
    );
  }
}
