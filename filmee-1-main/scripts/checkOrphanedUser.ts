import { initializeApp } from "firebase/app";
import { getFirestore, collection, getDocs, query, where, deleteDoc, getDoc, doc } from "firebase/firestore";
import * as dotenv from "dotenv";

// Load environment variables from .env file
dotenv.config();

const firebaseConfig = {
    apiKey: process.env.VITE_FIREBASE_API_KEY,
    authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.VITE_FIREBASE_APP_ID
};

// Initialize Firebase for script
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

/**
 * Check if a user exists and clean up orphaned content
 */
async function checkAndCleanupUser(targetUsername: string) {
    console.log(`🔍 Checking user: ${targetUsername}`);

    // 1. Check if user exists
    const usersQ = query(collection(db, "users"), where("username", "==", targetUsername));
    const usersSnap = await getDocs(usersQ);

    if (usersSnap.empty) {
        console.log(`❌ User "${targetUsername}" does NOT exist in database!`);
        console.log(`\n🧹 Cleaning up orphaned content...`);

        let totalDeleted = 0;

        // Delete orphaned dialogs
        const dialogsQ = query(collection(db, "dialogs"), where("username", "==", targetUsername));
        const dialogsSnap = await getDocs(dialogsQ);
        console.log(`  Found ${dialogsSnap.size} orphaned dialogs`);
        for (const d of dialogsSnap.docs) {
            await deleteDoc(d.ref);
            totalDeleted++;
        }

        // Delete orphaned reviews
        const reviewsQ = query(collection(db, "reviews"), where("userUsername", "==", targetUsername));
        const reviewsSnap = await getDocs(reviewsQ);
        console.log(`  Found ${reviewsSnap.size} orphaned reviews`);
        for (const r of reviewsSnap.docs) {
            await deleteDoc(r.ref);
            totalDeleted++;
        }

        // Delete orphaned comments
        const commentsQ = query(collection(db, "comments"), where("username", "==", targetUsername));
        const commentsSnap = await getDocs(commentsQ);
        console.log(`  Found ${commentsSnap.size} orphaned comments`);
        for (const c of commentsSnap.docs) {
            await deleteDoc(c.ref);
            totalDeleted++;
        }

        console.log(`\n✅ Cleanup complete! Deleted ${totalDeleted} orphaned documents.`);
    } else {
        const userData = usersSnap.docs[0].data();
        console.log(`✅ User EXISTS:`);
        console.log(`   ID: ${usersSnap.docs[0].id}`);
        console.log(`   Username: ${userData.username}`);
        console.log(`   Display Name: ${userData.displayName}`);
        console.log(`\n⚠️  If content still shows different info, it may need syncing.`);
    }
}

// Run the check
const username = process.argv[2] || "sunilkhkn";
console.log(`\n🔎 Checking for user: "${username}"\n`);

checkAndCleanupUser(username)
    .then(() => {
        console.log("\n✨ Done!");
        process.exit(0);
    })
    .catch((error) => {
        console.error("\n❌ Error:", error);
        process.exit(1);
    });
