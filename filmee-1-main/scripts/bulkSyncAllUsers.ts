/**
 * Bulk User Sync Script
 * 
 * This script syncs ALL user data across their dialogs, reviews, and comments.
 * Run this after making changes to user profiles or verification badges.
 * 
 * Usage: npx ts-node scripts/bulkSyncAllUsers.ts
 */

import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import * as path from 'path';

// Initialize Firebase Admin with service account
const serviceAccountPath = path.join(__dirname, '../functions/serviceAccountKey.json');

let app;
try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const serviceAccount = require(serviceAccountPath);
    app = initializeApp({
        credential: cert(serviceAccount)
    });
} catch (e) {
    console.error('Failed to load service account key.');
    console.error('Make sure functions/serviceAccountKey.json exists.');
    process.exit(1);
}

const db = getFirestore(app);

interface UserData {
    id: string;
    username?: string;
    displayName?: string;
    profileImageUrl?: string;
    verificationBadge?: string;
    email?: string;
}

async function syncUserData(user: UserData): Promise<{ dialogs: number; reviews: number; comments: number }> {
    const stats = { dialogs: 0, reviews: 0, comments: 0 };

    // Skip users without username
    if (!user.username) {
        console.log(`  ⚠️  Skipping user ${user.id} - no username set`);
        return stats;
    }

    // 1. Sync Dialogs
    const dialogsSnap = await db.collection('dialogs').where('userId', '==', user.id).get();
    for (const doc of dialogsSnap.docs) {
        await doc.ref.update({
            username: user.username,
            user: user.displayName || user.username,
            userAvatar: user.profileImageUrl || null,
            userVerificationBadge: user.verificationBadge || null
        });
        stats.dialogs++;
    }

    // 2. Sync Reviews
    const reviewsSnap = await db.collection('reviews').where('userId', '==', user.id).get();
    for (const doc of reviewsSnap.docs) {
        await doc.ref.update({
            userUsername: user.username,
            userDisplayName: user.displayName || user.username,
            userAvatar: user.profileImageUrl || null,
            userVerificationBadge: user.verificationBadge || null
        });
        stats.reviews++;
    }

    // 3. Sync Comments
    const commentsSnap = await db.collection('comments').where('userId', '==', user.id).get();
    for (const doc of commentsSnap.docs) {
        await doc.ref.update({
            username: user.username,
            user: user.displayName || user.username,
            userAvatar: user.profileImageUrl || null
        });
        stats.comments++;
    }

    return stats;
}

async function main() {
    console.log('🎬 Filmee Bulk User Sync');
    console.log('========================\n');

    // Get all users
    const usersSnap = await db.collection('users').get();
    console.log(`Found ${usersSnap.size} users to sync.\n`);

    let totalDialogs = 0;
    let totalReviews = 0;
    let totalComments = 0;
    let syncedUsers = 0;
    let skippedUsers = 0;

    for (const userDoc of usersSnap.docs) {
        const userData = { id: userDoc.id, ...userDoc.data() } as UserData;
        console.log(`Syncing: @${userData.username || '(no username)'} - ${userData.displayName || 'Unknown'}`);

        if (!userData.username) {
            skippedUsers++;
            continue;
        }

        try {
            const stats = await syncUserData(userData);
            totalDialogs += stats.dialogs;
            totalReviews += stats.reviews;
            totalComments += stats.comments;
            syncedUsers++;
            console.log(`  ✅ Updated ${stats.dialogs} dialogs, ${stats.reviews} reviews, ${stats.comments} comments`);
        } catch (error) {
            console.error(`  ❌ Error syncing user:`, error);
        }
    }

    console.log('\n========================');
    console.log('📊 SYNC COMPLETE');
    console.log('========================');
    console.log(`Users synced: ${syncedUsers}`);
    console.log(`Users skipped (no username): ${skippedUsers}`);
    console.log(`Dialogs updated: ${totalDialogs}`);
    console.log(`Reviews updated: ${totalReviews}`);
    console.log(`Comments updated: ${totalComments}`);
    console.log('========================\n');

    process.exit(0);
}

main().catch((error) => {
    console.error('Fatal error:', error);
    process.exit(1);
});
