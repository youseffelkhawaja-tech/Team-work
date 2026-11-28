set -e
ROOT="$(cd "$(dirname "$0")" && pwd)"; : "${KS_PASS:?set KS_PASS to your keystore password}"
export JAVA_HOME="$ROOT"/jdk-17.0.21.1+2; export PATH=$JAVA_HOME/bin:$PATH
BT="$ROOT"/sdk/android-13; AJ=$BT/android.jar
cd "$ROOT" && rm -rf out && mkdir -p out/cls out/res
$BT/aapt2 compile --dir app/res -o out/res.zip
$BT/aapt2 link -o out/base.apk -I $AJ --manifest app/AndroidManifest.xml --min-sdk-version 29 --target-sdk-version 33 --version-code 1 --version-name 1.0 -A app/assets out/res.zip
javac -encoding UTF-8 -source 8 -target 8 -cp $AJ -d out/cls app/src/com/cutroom/app/MainActivity.java 2>&1 | grep -v "^warning\|^Note" ; test -f out/cls/com/cutroom/app/MainActivity.class
java -cp $BT/lib/d8.jar com.android.tools.r8.D8 --release --min-api 29 --lib $AJ --output out out/cls/com/cutroom/app/*.class
cd out && cp base.apk unsigned.apk && zip -q -j unsigned.apk classes.dex && cd ..
$BT/zipalign -f 4 out/unsigned.apk out/aligned.apk
[ -f cutroom.keystore ] || keytool -genkeypair -keystore cutroom.keystore -alias cutroom -keyalg RSA -keysize 2048 -validity 10000 -storepass "$KS_PASS" -keypass "$KS_PASS" -dname "CN=CutRoom"
java -jar $BT/lib/apksigner.jar sign --ks cutroom.keystore --ks-key-alias cutroom --ks-pass env:KS_PASS --key-pass env:KS_PASS --out CutRoom.apk out/aligned.apk
java -jar $BT/lib/apksigner.jar verify --verbose CutRoom.apk | head -4
ls -la CutRoom.apk
