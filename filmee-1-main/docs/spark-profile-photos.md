# Profile photos on Spark

Existing and new accounts can replace a placeholder photo using the existing profile cropper. The cropped image is compressed to at most 90 KB, then stored once in a Firestore `media` document owned by the authenticated UID. Post photos use the same path with a 160 KB limit. Input images are limited to 10 MB. The application no longer calls Firebase Storage for these uploads.

The profile/post stores a short `/api/media?id=<uuid>` URL rather than duplicating image bytes in every record. The Vercel image endpoint reads only public media documents, checks the MIME type and image signature, and sends the image with a five-minute cache lifetime. Error responses are uncached. The Vite dev server uses the same handler. Rules prohibit changing an image's ownership/content after creation, reject oversized writes, and permit owner cleanup during account deletion. Images count against Spark's shared Firestore quota (1 GiB stored data and daily operation limits); this is suitable for compressed photos, not unlimited file storage.

Video upload inputs and the Add video control are removed. Editing/viewing existing video posts is preserved. No new video upload is offered.

The owner connection could list 61 legacy `profile_images/` files, but downloads returned 403 with “The billing account for the owning project is disabled in state closed”; the Firebase download endpoint returned 402. Original files and profile URLs are preserved. This change lets users upload replacement photos; it does not claim to recover inaccessible legacy files. The user narrowed the request to replacing placeholders on Spark. Old-photo restoration would require accessible copies or restored source-bucket access.

Firebase's published policy requires Blaze for Cloud Storage access beginning February 3, 2026, including existing buckets: https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024 . Firestore-backed photos avoid that service. No billing plan or billing account is changed.

The user approved the scoped production rules deployment on October 7, 2026. `firestore.spark-deletion.rules` was successfully compiled and released using `firebase.spark-deletion.json`; no billing plan, Storage rules or Cloud Functions changed. Live disposable existing-style and new verified accounts both saved a profile image, updated their profile URL and retrieved the original bytes through the anonymous media handler. Their test images and accounts were removed afterward. Main remains unchanged pending approval of the completed preview.
