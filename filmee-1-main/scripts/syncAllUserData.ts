import { initializeApp } from "firebase/app";
import { getFirestore, collection, getDocs, query, where, updateDoc } from "firebase/firestore";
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
 * Migration script to sync all users' profile data to their existing content
 * This fixes the issue where old content has outdated username/displayName/avatar
 * 
 * Run with: npx tsx scripts/syncAllUserData.ts
 */
async function syncAllUserData() {
    console.log("🔄 Starting full user data sync...");

    try {
        // 1. Get all users
        const usersSnap = await getDocs(collection(db, "users"));
        console.log(`📊 Found ${usersSnap.size} users to process`);

        let totalUpdates = 0;

        // 2. Process each user
        for (const userDoc of usersSnap.docs) {
            const userData = userDoc.data();
            const userId = userDoc.id;
            const username = userData.username;
            const displayName = userData.displayName;
            const profileImageUrl = userData.profileImageUrl;
            const verificationBadge = userData.verificationBadge || null;

            if (!username) {
                console.log(`⚠️  Skipping user ${userId} - no username`);
                continue;
            }

            console.log(`\n👤 Processing user: ${username} (${displayName})`);
            let userUpdates = 0;

            // 3. Update all dialogs for this user (by userId)
            const dialogsQ = query(collection(db, "dialogs"), where("userId", "==", userId));
            const dialogsSnap = await getDocs(dialogsQ);

            for (const dialogDoc of dialogsSnap.docs) {
                await updateDoc(dialogDoc.ref, {
                    username: username,
                    user: displayName,
                    userAvatar: profileImageUrl,
                    userVerificationBadge: verificationBadge
                });
                userUpdates++;
            }

            if (dialogsSnap.size > 0) {
                console.log(`  ✅ Updated ${dialogsSnap.size} dialogs`);
            }

            // 4. Update all reviews for this user (by userId)
            const reviewsQ = query(collection(db, "reviews"), where("userId", "==", userId));
            const reviewsSnap = await getDocs(reviewsQ);

            for (const reviewDoc of reviewsSnap.docs) {
                await updateDoc(reviewDoc.ref, {
                    userUsername: username,
                    userDisplayName: displayName,
                    userAvatar: profileImageUrl,
                    userVerificationBadge: verificationBadge
                });
                userUpdates++;
            }

            if (reviewsSnap.size > 0) {
                console.log(`  ✅ Updated ${reviewsSnap.size} reviews`);
            }

            // 5. Update all comments for this user (by userId)
            const commentsQ = query(collection(db, "comments"), where("userId", "==", userId));
            const commentsSnap = await getDocs(commentsQ);

            for (const commentDoc of commentsSnap.docs) {
                await updateDoc(commentDoc.ref, {
                    username: username,
                    user: displayName,
                    userAvatar: profileImageUrl
                });
                userUpdates++;
            }

            if (commentsSnap.size > 0) {
                console.log(`  ✅ Updated ${commentsSnap.size} comments`);
            }

            totalUpdates += userUpdates;

            if (userUpdates > 0) {
                console.log(`  📝 Total updates for ${username}: ${userUpdates}`);
            } else {
                console.log(`  ℹ️  No content found for ${username}`);
            }
        }

        console.log(`\n✨ Sync complete!`);
        console.log(`📊 Total documents updated: ${totalUpdates}`);
        console.log(`👥 Total users processed: ${usersSnap.size}`);

    } catch (error) {
        console.error("❌ Sync failed:", error);
        throw error;
    }
}

// Run the sync
syncAllUserData()
    .then(() => {
        console.log("\n✅ Full user data sync successful!");
        process.exit(0);
    })
    .catch((error) => {
        console.error("\n❌ Full user data sync failed:", error);
        process.exit(1);
    });
