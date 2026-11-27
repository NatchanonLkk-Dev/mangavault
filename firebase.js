const firebaseConfig = {
    apiKey: "AIzaSyCA_UmVW81HufjKQR6GQyS3JQyFvKp5UtQ",
    authDomain: "mangavault-cloud.firebaseapp.com",
    projectId: "mangavault-cloud",
    storageBucket: "mangavault-cloud.firebasestorage.app",
    messagingSenderId: "78981062813",
    appId: "1:78981062813:web:3992ef00d6e400fdd0f474"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
const mangaCollection = db.collection("manga_items");