import {
    collection,
    getDocs,
    query,
    where,
    updateDoc
} from "firebase/firestore";
import { db } from "../src/firebase";

/**
 * Migration script to sync all users' profile pictures to their existing content
 * This fixes the issue where tweets show greyed-out avatars instead of actual profile pictures
 * 
 * Run this once to migrate all existing data.
 */
async function migrateAvatars() {
    console.log("🔄 Starting avatar migration...");

    try {
        // 1. Get all users
        const usersSnap = await getDocs(collection(db, "users"));
        console.log(`📊 Found ${usersSnap.size} users to process`);

        let totalUpdates = 0;

        // 2. Process each user
        for (const userDoc of usersSnap.docs) {
            const userData = userDoc.data();
            const username = userData.username;
            const profileImageUrl = userData.profileImageUrl;

            if (!username) {
                console.log(`⚠️  Skipping user ${userDoc.id} - no username`);
                continue;
            }

            console.log(`\n👤 Processing user: ${username}`);
            let userUpdates = 0;

            // 3. Update all dialogs for this user
            const dialogsQ = query(collection(db, "dialogs"), where("username", "==", username));
            const dialogsSnap = await getDocs(dialogsQ);

            for (const dialogDoc of dialogsSnap.docs) {
                await updateDoc(dialogDoc.ref, { userAvatar: profileImageUrl });
                userUpdates++;
            }

            if (dialogsSnap.size > 0) {
                console.log(`  ✅ Updated ${dialogsSnap.size} dialogs`);
            }

            // 4. Update all reviews for this user
            const reviewsQ = query(collection(db, "reviews"), where("userUsername", "==", username));
            const reviewsSnap = await getDocs(reviewsQ);

            for (const reviewDoc of reviewsSnap.docs) {
                await updateDoc(reviewDoc.ref, { userAvatar: profileImageUrl });
                userUpdates++;
            }

            if (reviewsSnap.size > 0) {
                console.log(`  ✅ Updated ${reviewsSnap.size} reviews`);
            }

            // 5. Update all comments for this user
            const commentsQ = query(collection(db, "comments"), where("username", "==", username));
            const commentsSnap = await getDocs(commentsQ);

            for (const commentDoc of commentsSnap.docs) {
                await updateDoc(commentDoc.ref, { userAvatar: profileImageUrl });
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

        console.log(`\n✨ Migration complete!`);
        console.log(`📊 Total documents updated: ${totalUpdates}`);
        console.log(`👥 Total users processed: ${usersSnap.size}`);

    } catch (error) {
        console.error("❌ Migration failed:", error);
        throw error;
    }
}

// Run the migration
migrateAvatars()
    .then(() => {
        console.log("\n✅ Avatar migration successful!");
        process.exit(0);
    })
    .catch((error) => {
        console.error("\n❌ Avatar migration failed:", error);
        process.exit(1);
    });
