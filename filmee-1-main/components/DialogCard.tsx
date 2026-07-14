import React from 'react';
import { Avatar } from './ui';
import { MessageSquare, Heart, Repeat, Share } from 'lucide-react';
import { Dropdown } from './Dropdown';
import { formatRelativeTime } from '../utils/dateUtils';
import { VerificationBadge } from './VerificationBadge';
import { useTheme } from './ThemeContext';

import { ReportModal } from './ReportModal';
import { mockDb } from '../mockDb';
import { showAppToast } from './NetworkProvider';

interface DialogCardProps {
  id?: string; // Added id for reporting
  avatarSrc: string;
  name: string;
  handle: string;
  time: string;
  timestamp?: string;
  text: string;
  comments: number;
  retweets: number;
  likes: number;
  reviewCount?: number;
  onEdit: () => void;
  onDelete: () => void;
  onReply?: () => void;
  onClick?: () => void;
}

export function DialogCard({
  id, avatarSrc, name, handle, time, timestamp, text, comments, retweets, likes, reviewCount = 0, onEdit, onDelete, onReply, onClick
}: DialogCardProps) {
  const { theme } = useTheme();
  const [isReportModalOpen, setIsReportModalOpen] = React.useState(false);

  const handleReport = async (reason: string) => {
    if (id) {
      await mockDb.createReport(reason, id, handle);
      showAppToast('Thanks. Your report was sent for review.', 'success');
    }
  };

  return (
    <>
      <div className={`bg-transparent p-0 py-4 px-4 mb-6 border-b pb-4 ${theme === 'light' ? 'border-slate-200' : 'border-slate-800'}`} onClick={onClick}>
        <div className="flex items-start gap-4">
          <Avatar src={avatarSrc} alt={`${name}'s avatar`} />
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <div className="flex items-baseline gap-2">
                <span className={`font-bold ${theme === 'light' ? 'text-slate-900' : 'text-slate-100'}`}>{name}</span>
                <VerificationBadge reviewCount={reviewCount} size={16} />
                <span className="text-slate-500">@{handle}</span>
                <span className="text-slate-500">· {formatRelativeTime(timestamp || time)}</span>
              </div>
              <Dropdown onEdit={onEdit} onDelete={onDelete} onReport={() => setIsReportModalOpen(true)} />
            </div>
            <p className={`mt-1 ${theme === 'light' ? 'text-slate-800' : 'text-slate-200'}`}>{text}</p>
            <div className="flex items-center gap-6 mt-4 text-slate-500">
              <div className="flex items-center gap-2 hover:text-blue-400 transition-colors">
                <MessageSquare size={18} />
                <span>{comments}</span>
              </div>
              <div className="flex items-center gap-2 hover:text-green-400 transition-colors">
                <Repeat size={18} />
                <span>{retweets}</span>
              </div>
              <div className="flex items-center gap-2 hover:text-pink-400 transition-colors">
                <Heart size={18} />
                <span>{likes}</span>
              </div>
              <Share size={18} className="hover:text-blue-400 transition-colors" />
            </div>
          </div>
        </div>
      </div>
      <ReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        onSubmit={handleReport}
      />
    </>
  );
}
