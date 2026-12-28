import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api_service.dart';

class AiAssistantScreen extends StatefulWidget {
  final String serverOrigin;
  final String mode; // 'chat' | 'editor' | 'both'

  const AiAssistantScreen({
    super.key,
    required this.serverOrigin,
    this.mode = 'chat',
  });

  @override
  State<AiAssistantScreen> createState() => _AiAssistantScreenState();
}

class _AiAssistantScreenState extends State<AiAssistantScreen>
    with SingleTickerProviderStateMixin {
  static const List<String> _languages = [
    'Kiswahili',
    'English',
    'Français',
    'Español',
    'Português',
    'العربية',
  ];

  static const List<String> _tones = [
    'Hype Gaming',
    'Kirafiki',
    'Kitaalamu',
    'Rasmi',
  ];

  static const List<Map<String, String>> _actions = [
    {'id': 'proofread', 'label': 'Sahihisha'},
    {'id': 'rewrite', 'label': 'Andika Upya'},
    {'id': 'translate', 'label': 'Tafsiri'},
    {'id': 'shorten', 'label': 'Fupisha'},
    {'id': 'expand', 'label': 'Refusha'},
    {'id': 'caption', 'label': 'Caption'},
  ];

  TabController? _tabController;
  final TextEditingController _draftController = TextEditingController();
  final TextEditingController _resultController = TextEditingController();
  final TextEditingController _chatController = TextEditingController();
  final ScrollController _chatScrollController = ScrollController();

  String _language = 'Kiswahili';
  String _tone = 'Hype Gaming';
  String? _activeAction;
  String _editorError = '';

  final List<Map<String, String>> _messages = [];
  bool _chatLoading = false;
  String _chatError = '';

  @override
  void initState() {
    super.initState();
    if (widget.mode == 'both') {
      _tabController = TabController(length: 2, vsync: this);
    }
    _loadLanguagePref();
  }

  Future<void> _loadLanguagePref() async {
    final prefs = await SharedPreferences.getInstance();
    final saved = prefs.getString('lega_ai_language');
    if (saved != null && _languages.contains(saved) && mounted) {
      setState(() => _language = saved);
    }
  }

  Future<void> _saveLanguagePref(String value) async {
    setState(() => _language = value);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('lega_ai_language', value);
  }

  @override
  void dispose() {
    _tabController?.dispose();
    _draftController.dispose();
    _resultController.dispose();
    _chatController.dispose();
    _chatScrollController.dispose();
    super.dispose();
  }

  void _copy(String text) {
    if (text.trim().isEmpty) return;
    Clipboard.setData(ClipboardData(text: text));
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Imenakiliwa (Copied)!')),
    );
  }

  Future<void> _runEditAction(String action) async {
    final text = _draftController.text.trim();
    if (text.isEmpty) {
      setState(() => _editorError = 'Andika au bandika maandishi kwanza.');
      return;
    }
    setState(() {
      _activeAction = action;
      _editorError = '';
    });
    try {
      final result = await LegaApiService.editTextWithAi(
        widget.serverOrigin,
        text: text,
        action: action,
        targetLanguage: _language,
        tone: _tone,
      );
      if (mounted) {
        setState(() => _resultController.text = result);
      }
    } catch (e) {
      if (mounted) {
        setState(() => _editorError = e.toString().replaceFirst('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => _activeAction = null);
    }
  }

  Future<void> _sendChat([String? overrideText]) async {
    final text = (overrideText ?? _chatController.text).trim();
    if (text.isEmpty || _chatLoading) return;
    setState(() {
      _messages.add({'role': 'user', 'text': text});
      if (overrideText == null) _chatController.clear();
      _chatLoading = true;
      _chatError = '';
    });
    _scrollChatToBottom();

    try {
      final reply = await LegaApiService.chatWithAi(
        widget.serverOrigin,
        messages: _messages,
        language: _language,
      );
      if (mounted) {
        setState(() => _messages.add({'role': 'model', 'text': reply}));
        _scrollChatToBottom();
      }
    } catch (e) {
      if (mounted) {
        setState(() => _chatError = e.toString().replaceFirst('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => _chatLoading = false);
    }
  }

  void _scrollChatToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_chatScrollController.hasClients) {
        _chatScrollController.animateTo(
          _chatScrollController.position.maxScrollExtent,
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOut,
        );
      }
    });
  }

  Widget _buildEditorTab() {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        TextField(
          controller: _draftController,
          maxLines: 5,
          maxLength: 4000,
          decoration: InputDecoration(
            hintText: 'Andika au bandika maandishi hapa (ujumbe, caption, tangazo)...',
            filled: true,
            fillColor: const Color(0xFF0D1330),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(16),
              borderSide: BorderSide(color: const Color(0xFF3B82F6).withAlpha(80)),
            ),
          ),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: _tones.map((t) {
            final selected = _tone == t;
            return ChoiceChip(
              label: Text(t, style: const TextStyle(fontSize: 11)),
              selected: selected,
              selectedColor: const Color(0xFF7C3AED),
              backgroundColor: const Color(0xFF0D1536),
              onSelected: (_) => setState(() => _tone = t),
            );
          }).toList(),
        ),
        const SizedBox(height: 12),
        GridView.count(
          crossAxisCount: 2,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 8,
          crossAxisSpacing: 8,
          childAspectRatio: 2.8,
          children: _actions.map((item) {
            final id = item['id']!;
            final label = id == 'translate' ? 'Tafsiri ($_language)' : item['label']!;
            final busy = _activeAction == id;
            return ElevatedButton.icon(
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF0D1536),
                foregroundColor: Colors.white,
                side: BorderSide(color: const Color(0xFF3B82F6).withAlpha(90)),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
              onPressed: _activeAction != null ? null : () => _runEditAction(id),
              icon: busy
                  ? const SizedBox(
                      width: 14,
                      height: 14,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.auto_awesome, size: 15, color: Color(0xFF60A5FA)),
              label: Text(label, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12)),
            );
          }).toList(),
        ),
        if (_editorError.isNotEmpty) ...[
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: Colors.red.withAlpha(40),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: Colors.redAccent.withAlpha(90)),
            ),
            child: Text(_editorError, style: const TextStyle(color: Color(0xFFFECACA), fontSize: 12)),
          ),
        ],
        const SizedBox(height: 16),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              'Matokeo ya AI ($_language)',
              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: Color(0xFF93C5FD)),
            ),
            Row(
              children: [
                TextButton(
                  onPressed: () {
                    if (_resultController.text.trim().isNotEmpty) {
                      setState(() => _draftController.text = _resultController.text);
                    }
                  },
                  child: const Text('Tumia'),
                ),
                TextButton.icon(
                  onPressed: () => _copy(_resultController.text),
                  icon: const Icon(Icons.copy, size: 14),
                  label: const Text('Copy'),
                ),
              ],
            ),
          ],
        ),
        TextField(
          controller: _resultController,
          maxLines: 5,
          decoration: InputDecoration(
            hintText: 'Matokeo yaliyohaririwa au kutafsiriwa yataonekana hapa...',
            filled: true,
            fillColor: const Color(0xFF050919),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(16),
              borderSide: BorderSide(color: const Color(0xFF7C3AED).withAlpha(100)),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildChatTab() {
    return Column(
      children: [
        Expanded(
          child: _messages.isEmpty
              ? ListView(
                  padding: const EdgeInsets.all(20),
                  children: [
                    const SizedBox(height: 24),
                    const Icon(Icons.auto_awesome, color: Color(0xFFA78BFA), size: 42),
                    const SizedBox(height: 10),
                    const Text(
                      'Uliza LEGA AI Chochote',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      widget.mode == 'chat'
                          ? 'Andika kwa $_language au lugha yoyote. Uhariri wa maandishi upo ndani ya Admin Mode.'
                          : 'Andika kwa $_language au lugha yoyote — nitakusaidia kuandika, kutafsiri, na kurekebisha maandishi.',
                      textAlign: TextAlign.center,
                      style: const TextStyle(fontSize: 12, color: Colors.white60),
                    ),
                    const SizedBox(height: 16),
                    Wrap(
                      alignment: WrapAlignment.center,
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        'Niandikie tangazo la mechi ya leo',
                        'Nisaidie bio ya profaili ya mchezaji',
                        'Tafsiri ujumbe kwenda Kiingereza',
                      ].map((prompt) {
                        return ActionChip(
                          label: Text(prompt, style: const TextStyle(fontSize: 12)),
                          backgroundColor: const Color(0xFF0D1536),
                          onPressed: () => _sendChat(prompt),
                        );
                      }).toList(),
                    ),
                  ],
                )
              : ListView.builder(
                  controller: _chatScrollController,
                  padding: const EdgeInsets.all(14),
                  itemCount: _messages.length + (_chatLoading ? 1 : 0),
                  itemBuilder: (context, idx) {
                    if (idx == _messages.length) {
                      return const Padding(
                        padding: EdgeInsets.symmetric(vertical: 8),
                        child: Row(
                          children: [
                            SizedBox(
                              width: 14,
                              height: 14,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            ),
                            SizedBox(width: 8),
                            Text('LEGA AI inafikiria...', style: TextStyle(fontSize: 12, color: Colors.white70)),
                          ],
                        ),
                      );
                    }
                    final msg = _messages[idx];
                    final isUser = msg['role'] == 'user';
                    final text = msg['text'] ?? '';
                    return Align(
                      alignment: isUser ? Alignment.centerRight : Alignment.centerLeft,
                      child: Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.84),
                        child: Column(
                          crossAxisAlignment: isUser ? CrossAxisAlignment.end : CrossAxisAlignment.start,
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                              decoration: BoxDecoration(
                                color: isUser ? const Color(0xFF2563EB) : const Color(0xFF0D1330),
                                borderRadius: BorderRadius.circular(14),
                                border: isUser
                                    ? null
                                    : Border.all(color: const Color(0xFF7C3AED).withAlpha(90)),
                              ),
                              child: Text(text, style: const TextStyle(fontSize: 13, height: 1.4)),
                            ),
                            if (!isUser)
                              Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  TextButton(
                                    onPressed: () => _copy(text),
                                    child: const Text('Copy', style: TextStyle(fontSize: 11)),
                                  ),
                                  if (widget.mode == 'both')
                                    TextButton(
                                      onPressed: () {
                                        _draftController.text = text;
                                        _tabController?.animateTo(0);
                                      },
                                      child: const Text('Weka kwa Mhariri', style: TextStyle(fontSize: 11)),
                                    ),
                                ],
                              ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
        ),
        if (_chatError.isNotEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
            child: Text(_chatError, style: const TextStyle(color: Color(0xFFFECACA), fontSize: 12)),
          ),
        Container(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 14),
          color: const Color(0xFF080D24),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _chatController,
                  minLines: 1,
                  maxLines: 3,
                  decoration: InputDecoration(
                    hintText: 'Andika ujumbe kwa $_language...',
                    isDense: true,
                    filled: true,
                    fillColor: const Color(0xFF0D1330),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14),
                      borderSide: BorderSide.none,
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              IconButton.filled(
                style: IconButton.styleFrom(backgroundColor: const Color(0xFF7C3AED)),
                onPressed: _chatLoading ? null : () => _sendChat(),
                icon: const Icon(Icons.send, color: Colors.white),
              ),
            ],
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final isBoth = widget.mode == 'both' && _tabController != null;
    final title = widget.mode == 'editor'
        ? 'Edita Maandishi (Admin)'
        : widget.mode == 'chat'
            ? 'AI Chat Msaidizi'
            : 'Msaidizi AI';

    return Scaffold(
      appBar: AppBar(
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18)),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: DropdownButtonHideUnderline(
              child: DropdownButton<String>(
                value: _language,
                dropdownColor: const Color(0xFF0D1330),
                icon: const Icon(Icons.language, size: 18, color: Color(0xFF60A5FA)),
                items: _languages
                    .map((l) => DropdownMenuItem(value: l, child: Text(l, style: const TextStyle(fontSize: 12))))
                    .toList(),
                onChanged: (v) {
                  if (v != null) _saveLanguagePref(v);
                },
              ),
            ),
          ),
        ],
        bottom: isBoth
            ? TabBar(
                controller: _tabController,
                tabs: const [
                  Tab(icon: Icon(Icons.edit_note), text: 'Edita Maandishi'),
                  Tab(icon: Icon(Icons.chat_bubble_outline), text: 'AI Chat'),
                ],
              )
            : null,
      ),
      body: isBoth
          ? TabBarView(
              controller: _tabController,
              children: [
                _buildEditorTab(),
                _buildChatTab(),
              ],
            )
          : (widget.mode == 'editor' ? _buildEditorTab() : _buildChatTab()),
    );
  }
}
