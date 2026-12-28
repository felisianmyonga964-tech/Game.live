# LEGA GAMING LIVE — Flutter Android Screen Share App

Hii ni **starter kit ya Flutter** inayokuwezesha kutengeneza **APK ya Android ya kweli** inayoruhusu wachezaji kushare skrini ya simu moja kwa moja (**Android MediaProjection**) wakiwa wanacheza **eFootball, EA SPORTS FC, FC Mobile, au FIFA Mods**, na watazamaji wote wataiona **live ndani ya web app yako ya LEGA GAMING LIVE** (pamoja na Live Chat, Likes, na idadi ya watazamaji)!

---

## Njia ya 1: Kutengeneza APK BILA KOMPYUTA (Kwa Simu Tu kupitia GitHub)

Faili la `.github/workflows/build-flutter-apk.yml` tayari lipo ndani ya mradi huu! Fuata hatua hizi kutoka kwenye simu yako:

1. **Unganisha / Push mradi huu kwenye GitHub** (tumia kitufe cha **GitHub** hapa AI Studio ku-push repo mpya kwenye akaunti yako ya GitHub).
2. Fungua repository yako kwenye **github.com** kwa browser ya simu yako.
3. Gusa kichupo cha **Actions** (ikiwa haionekani, washa "Workflows").
4. Chagua **Build LEGA GAMING LIVE Android APK**.
5. Gusa **Run workflow** -> **Run workflow** (subiri dakika 4–6 hadi tiki ya kijani itokee).
6. Fungua run hiyo iliyokamilika, shuka chini sehemu ya **Artifacts**, kisha gusa **`LEGA-GAMING-LIVE-Android-APK`** kupakua faili la zip.
7. Fungua zip hiyo kwenye simu yako na usakinishe **`app-release.apk`**!

---

## Njia ya 2: Hatua za Kufungua na Ku-build APK Kwenye Kompyuta (Android Studio / VS Code)

### 1. Sakinisha Flutter
- Pakua na sakinisha **Flutter SDK** (`https://docs.flutter.dev/get-started/install`) na **Android Studio** (au VS Code + Flutter extension).
- Kwenye terminal, thibitisha: `flutter doctor`

### 2. Tengeneza mradi mpya wa Flutter
```bash
flutter create lega_gaming_live_mobile
cd lega_gaming_live_mobile
```

### 3. Nakili mafaili haya kwenye mradi wako
Nakili mafaili kutoka kwenye folda hili la `flutter-companion/`:
- `pubspec.yaml` -> badilisha `pubspec.yaml` ya mradi wako
- `android/app/src/main/AndroidManifest.xml` -> badilisha `android/app/src/main/AndroidManifest.xml`
- `lib/main.dart` -> badilisha `lib/main.dart`

### 4. Kagua `android/app/build.gradle`
Hakikisha `minSdkVersion` ni **24** au zaidi (kwa ajili ya `flutter_webrtc` na `MediaProjection`):
```gradle
defaultConfig {
    minSdk 24
    targetSdk 34
}
```

### 5. Weka URL ya Server yako ya LEGA GAMING LIVE
Kwenye `lib/main.dart`, badilisha `kDefaultServerOrigin` iwe URL ya app yako iliyo-publish (bila `/` mwishoni), kwa mfano:
```dart
const String kDefaultServerOrigin =
    'https://ais-pre-ntl6jascdfg74fusqifxuo-344862703937.europe-west2.run.app';
```
*(Unaweza pia kuibadilisha moja kwa moja ndani ya skrini ya app kabla ya kubonyeza Go Live!)*

### 6. Sakinisha packages na utengeneze APK
```bash
flutter pub get
flutter build apk --release
```
APK yako itapatikana kwenye:
`build/app/outputs/flutter-apk/app-release.apk`

---

## Jinsi ya Kutumia Kwenye Simu ya Android
1. Sakinisha `app-release.apk` kwenye simu yako ya Android.
2. Fungua **LEGA GAMING LIVE Broadcaster**, andika jina lako, kichwa cha mechi, na chagua mchezo.
3. Bonyeza **Go Live (Share Screen)**.
4. Android itaomba ruhusa ya **"Start recording or casting"** (`MediaProjection`) — bonyeza **Start now**.
5. Fungua **eFootball** au **FC Mobile** na uanze kucheza! Huduma ya foreground itaendelea kuendesha live stream chinichini wakati watazamaji wanatazama ndani ya web app.
6. Ukimaliza, rudi kwenye app na ubonyeze **End Stream**.

---

## Kidokezo Muhimu Kuhusu Mtandao wa Simu (4G/5G)
- Kwenye Wi-Fi moja au mitandao ya kawaida, WebRTC STUN inafanya kazi moja kwa moja.
- Kwa watazamaji walio kwenye mitandao migumu ya simu (NAT kali), weka **TURN server** kwenye Secrets za server yako (`TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL`). App hii ya Flutter inasoma moja kwa moja kutoka `/api/ice-servers`.

## Faili Zinazokosekana / Hatua za Kuongeza Firebase Moja kwa Moja Kwenye APK
- Faili la `flutter-companion/android/app/google-services.json` halipo bado — pakua kutoka Firebase Console kwa project `hazel-scanner-13zd3` kisha liweke hapo ikiwa unataka Firebase Auth & Firestore zifanye kazi moja kwa moja ndani ya APK.
- Picha za **profile**, **logo za timu**, na **posts** tayari zinapakiwa moja kwa moja kutoka kwenye simu kwenda `/api/uploads` ya server yako.
- Kwa **Admin Passcode**, usiweke nenosiri wazi ndani ya code. Weka siri yako kwenye **Settings -> Secrets** kama `ADMIN_PASSCODE`, au liweke mara ya kwanza unapofungua skrini ya Admin Dashboard / League Table Unlock.

