import { Notification } from '../types';

export interface NotificationPresentation {
    actionText: string;
    destination: 'profile' | 'content';
    contentType?: 'dialog' | 'review';
}

const inferContentType = (notification: Notification): 'dialog' | 'review' => {
    if (notification.contentType) return notification.contentType;
    return notification.postText?.toLowerCase().includes('review') ? 'review' : 'dialog';
};

/** Central source for user-facing notification copy and click behavior. */
export const getNotificationPresentation = (notification: Notification): NotificationPresentation => {
    if (notification.type === 'follow') {
        return { actionText: 'started following you', destination: 'profile' };
    }

    const contentType = inferContentType(notification);
    const contentLabel = contentType === 'review' ? 'review' : 'Dialog';
    const actionText = (() => {
        switch (notification.type) {
            case 'like':
                if (notification.commentId) return notification.parentCommentId ? 'liked your reply' : 'liked your comment';
                return `liked your ${contentLabel}`;
            case 'repost':
                return `reposted your ${contentLabel}`;
            case 'comment':
                return notification.parentCommentId ? 'replied to your comment' : `replied to your ${contentLabel}`;
            case 'mention':
                return `mentioned you in a ${contentLabel}`;
            default:
                return `interacted with your ${contentLabel}`;
        }
    })();

    return {
        actionText,
        destination: notification.postId ? 'content' : 'profile',
        contentType,
    };
};
