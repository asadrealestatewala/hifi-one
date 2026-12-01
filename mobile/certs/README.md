`app-updates.pem` is the certificate the app uses to check that automatic updates came from our server.
It is public (no private key). Fetch it from the live server before building an APK:

    curl -fsS https://hifimarketing.co/api/app-updates/certificate -o mobile/certs/app-updates.pem

The private key never leaves the server (STORAGE_DIR/app-updates/signing). If that key is lost, every phone needs a new APK.
