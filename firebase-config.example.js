// Firebase Console > Project settings > Your apps > SDK setup and configuration
// のWebアプリ設定値を確認して firebase-config.js を作成してください。
// firebase-config.js は .gitignore 対象のためGitHubには登録されません。
// FirebaseのWeb設定値はサーバー秘密鍵ではありませんが、FirestoreのSecurity Rules等で保護が必要です。
export const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT.firebasestorage.app",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId: "YOUR_APP_ID"
};
