import {
    collection,
    getDocs,
    query,
    where,
    deleteDoc
} from "firebase/firestore";
import { db } from "../src/firebase";

/**
 * Cleanup script to remove orphaned data for specific users
 * 
 * Run with: npx tsx scripts/cleanupOrphanedData.ts
 */
async function cleanupOrphanedData() {
    console.log("🧹 Starting orphaned data cleanup...");

    const targetUsername = "vikramrathore745";
    console.log(`🎯 Targeting username: ${targetUsername}`);

    try {
        let totalDeleted = 0;

        // 1. Delete Dialogs (Tweets)
        const dialogsQ = query(collection(db, "dialogs"), where("username", "==", targetUsername));
        const dialogsSnap = await getDocs(dialogsQ);

        console.log(`Found ${dialogsSnap.size} dialogs to delete.`);

        for (const doc of dialogsSnap.docs) {
            await deleteDoc(doc.ref);
            process.stdout.write("."); // Progress indicator
        }
        totalDeleted += dialogsSnap.size;
        console.log(`\n✅ Deleted ${dialogsSnap.size} dialogs.`);

        // 2. Delete Reviews
        const reviewsQ = query(collection(db, "reviews"), where("userUsername", "==", targetUsername));
        const reviewsSnap = await getDocs(reviewsQ);

        console.log(`Found ${reviewsSnap.size} reviews to delete.`);

        for (const doc of reviewsSnap.docs) {
            await deleteDoc(doc.ref);
            process.stdout.write(".");
        }
        totalDeleted += reviewsSnap.size;
        console.log(`\n✅ Deleted ${reviewsSnap.size} reviews.`);

        // 3. Delete Comments
        const commentsQ = query(collection(db, "comments"), where("username", "==", targetUsername));
        const commentsSnap = await getDocs(commentsQ);

        console.log(`Found ${commentsSnap.size} comments to delete.`);

        for (const doc of commentsSnap.docs) {
            await deleteDoc(doc.ref);
            process.stdout.write(".");
        }
        totalDeleted += commentsSnap.size;
        console.log(`\n✅ Deleted ${commentsSnap.size} comments.`);

        console.log(`\n✨ Cleanup complete! Total documents deleted: ${totalDeleted}`);

    } catch (error) {
        console.error("❌ Cleanup failed:", error);
        throw error;
    }
}

// Run the cleanup
cleanupOrphanedData()
    .then(() => {
        console.log("\n✅ Cleanup successful!");
        process.exit(0);
    })
    .catch((error) => {
        console.error("\n❌ Cleanup failed:", error);
        process.exit(1);
    });
