# NovaTV : lecteur IPTV pour navigateur, TV LG (webOS) et TV Android

NovaTV est un **lecteur** : il ne contient et ne fournit aucune chaîne. L'utilisateur se connecte avec son propre abonnement (Xtream Codes ou playlist M3U).

Le même code (dossier `app/`) sert pour les trois versions :

| Version | Fichier produit | Appareils |
|---|---|---|
| Web | `dist/web/` | Navigateur PC, Mac, tablette |
| Windows | `NovaTV-Windows-Setup.exe` (dans Releases) | PC Windows 10 et 11, sans blocage des fournisseurs IPTV |
| LG webOS | `dist/com.novatv.player_1.0.0_all.ipk` | TV LG OLED et LCD de 2020 et après (webOS 5 ou plus récent) |
| Android TV | APK construit depuis `android/` | Android TV et Google TV, Android 7 ou plus (Sony, Philips, TCL, Hisense, Xiaomi Mi Box, Chromecast avec Google TV, Nvidia Shield…) |

## Télécommande
- Flèches : se déplacer. OK : choisir.
- Sur une chaîne : un 1er OK lance la chaîne dans l'aperçu, un 2e OK la met en plein écran.
- En plein écran : CH +/− (ou flèches haut/bas) pour changer de chaîne, OK pour afficher le nom et le programme en cours.
- Films et séries en plein écran : gauche/droite pour reculer ou avancer de 10 s, OK pour pause.
- Retour : quitter le plein écran, puis revenir à l'accueil.
- Touche jaune : ajouter aux favoris ou retirer des favoris.

## Construire
Il faut Node.js 18 ou plus récent.
```
npm install
npm run build
```
Le dossier `dist/` contient ensuite la version web et le paquet LG `.ipk`, et le projet `android/` est prêt.

## Installer sur une TV LG (mode développeur)
1. Créez un compte gratuit sur https://webostv.developer.lge.com.
2. Sur la TV, installez l'application **Developer Mode** depuis le LG Content Store, connectez-vous avec ce compte, activez **Dev Mode Status** puis **Key Server**. La TV redémarre. Notez son adresse IP.
3. Sur le PC (même réseau Wi-Fi) :
   ```
   npx ares-setup-device        (ajouter la TV : son IP, port 9922, utilisateur prisoner)
   npx ares-novacom --device tv --getkey      (saisir la phrase affichée sur la TV)
   npx ares-install --device tv dist/com.novatv.player_1.0.0_all.ipk
   npx ares-launch --device tv com.novatv.player
   ```
Le mode développeur reste actif 50 heures ; on le prolonge depuis l'app Developer Mode. Pour une installation définitive chez des clients, il faut passer par le LG Content Store (voir plus bas).

## Construire et installer l'APK Android TV
**Option A, avec Android Studio :** ouvrez le dossier `android/` (après `npm run build`), puis menu *Build > Build APK(s)*.

**Option B, sans rien installer :** envoyez le projet sur un dépôt GitHub. Le fichier `.github/workflows/build.yml` construit l'APK et le `.ipk` automatiquement ; ils se téléchargent depuis l'onglet *Actions*.

**Installer l'APK sur la TV :** activez les options développeur et le débogage USB/réseau, puis `adb connect <IP-de-la-TV>` et `adb install app-debug.apk`. Autre possibilité : déposez l'APK sur un lien et installez-le avec l'app *Downloader*.

## Avant de vendre l'application
- **Nom définitif :** « NovaTV » est un nom provisoire. Vérifiez qu'il n'est pas déjà une marque déposée (INPI / EUIPO) avant de publier. L'identifiant `com.novatv.player` se change dans `webos/appinfo.json` et `android/app/build.gradle`.
- **Comptes développeur :** Google Play Console (25 $ une fois) ; LG Seller Lounge (https://seller.lgappstv.com, inscription en tant qu'entreprise).
- **Politique de confidentialité :** une page web publique est obligatoire sur les deux stores. Elle doit dire que les identifiants restent sur l'appareil et ne sont envoyés qu'au serveur choisi par l'utilisateur.
- **Règles des stores :** l'application doit rester un lecteur vide. Pas de chaînes, de playlist ou de fournisseur intégré ou recommandé. Il faut l'écrire clairement dans la description, sinon l'app est refusée ou retirée.
- **Signature Android :** la clé de publication est rangée dans deux secrets GitHub (`NOVA_KEYSTORE_B64`, `NOVA_KEY_PASSWORD`). À chaque envoi, GitHub produit alors `NovaTV-GooglePlay.aab` (à envoyer dans la Google Play Console) et `NovaTV-AndroidTV.apk` signé, dans l'onglet *Releases*. Le numéro de version augmente tout seul. Gardez une sauvegarde de la clé hors de GitHub.
- **Android 16 :** l'app cible l'API 36, comme Google Play l'exige depuis le 31 août 2026.
- **Images pour les stores :** `assets/` contient une icône et une bannière provisoires (`banner_store.png` en 1280×720), à remplacer par votre logo définitif.

## Organisation du code
- `app/` : l'application (HTML, CSS, JavaScript). C'est ici qu'on fait les modifications.
- `webos/appinfo.json` : description de l'app pour LG.
- `desktop/` : l'application Windows (Electron). F11 pour le plein écran.
- `android/` : l'enveloppe Android TV (WebView plein écran, touches de la télécommande, bannière du lanceur TV).
- `build.sh` : construit toutes les versions.
