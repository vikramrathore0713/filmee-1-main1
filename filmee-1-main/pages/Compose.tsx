import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { X, Image as ImageIcon, Loader2 } from 'lucide-react';
import { Button } from '../components/ui';
import { mockDb, DEFAULT_AVATAR } from '../mockDb';
import { showAppToast } from '../components/NetworkProvider';
import { draftStore } from '../utils/draftStore';
import { navigateBackOrHome } from '../utils/navigation';

export default function Compose() {
    const navigate = useNavigate();
    const location = useLocation();
    const dialogToEdit = location.state?.dialogToEdit;
    const draftScope = `compose:page:${dialogToEdit?.id || 'new'}`;

    const [text, setText] = useState(() => (
        draftStore.read<{ text: string }>(draftScope)?.text || ''
    ));
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [isUploading, setIsUploading] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [currentUser, setCurrentUser] = useState<any>(null);

    useEffect(() => {
        const fetchUser = async () => {
            try {
                const user = await mockDb.getMe();
                setCurrentUser(user);
            } catch (e) {
                console.error("Failed to fetch user", e);
            }
        };
        fetchUser();

        if (dialogToEdit) {
            setText(dialogToEdit.text);
            setImagePreview(dialogToEdit.imageUrl || null);
        }
    }, [dialogToEdit]);

    useEffect(() => {
        draftStore.write(draftScope, { text });
    }, [draftScope, text]);

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            setImageFile(file);
            const reader = new FileReader();
            reader.onloadend = () => {
                setImagePreview(reader.result as string);
            };
            reader.readAsDataURL(file);
        }
    };

    const removeImage = () => {
        setImageFile(null);
        setImagePreview(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
    };

    const handleSubmit = async () => {
        if (!text.trim() && !imageFile && !imagePreview) return;

        setIsUploading(true);
        try {
            let imageUrl = dialogToEdit?.imageUrl;
            if (imageFile) {
                const sanitizedName = imageFile.name.replace(/[^a-zA-Z0-9.]/g, "_");
                const path = `dialogs/${Date.now()}_${sanitizedName}`;
                imageUrl = await mockDb.uploadImage(imageFile, path);
            } else if (!imagePreview && dialogToEdit) {
                imageUrl = null;
            }

            if (dialogToEdit) {
                await mockDb.updateDialog(dialogToEdit.id, text, imageUrl);
            } else {
                await mockDb.createDialog(text, imageUrl);
            }

            draftStore.remove(draftScope);
            navigate('/home');
        } catch (error) {
            console.error("Error posting dialog:", error);
            showAppToast('We could not publish that yet. Your draft is still here.', 'error');
        } finally {
            setIsUploading(false);
        }
    };

    const avatarSrc = currentUser?.profileImageUrl || DEFAULT_AVATAR;
    return (
        <div className="flex min-h-dvh flex-col bg-background text-foreground">
            {/* Header */}
            <div className="sticky top-0 z-10 border-b border-border bg-background">
                <div className="mx-auto flex min-h-16 w-full max-w-[46rem] items-center justify-between px-4">
                    <button onClick={() => navigateBackOrHome(navigate)} className="pressable min-h-11 rounded-xl px-2 text-sm font-bold text-muted-foreground hover:text-foreground">Cancel</button>
                    <div className="text-center">
                        <p className="text-sm font-extrabold">{dialogToEdit ? 'Edit dialog' : 'New dialog'}</p>
                    </div>
                    <Button
                        onClick={handleSubmit}
                        disabled={(!text.trim() && !imageFile && !imagePreview) || isUploading}
                        className="h-10 rounded-xl px-5"
                    >
                        {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : (dialogToEdit ? 'Update' : 'Post')}
                    </Button>
                </div>
            </div>

            {/* Body */}
            <div className="mx-auto flex w-full max-w-[46rem] flex-1 gap-3 p-4 sm:p-6">
                <div className="shrink-0">
                    <img
                        src={avatarSrc}
                        alt="avatar"
                        className="h-10 w-10 rounded-full border border-border object-cover"
                    />
                </div>
                <div className="flex-1 flex flex-col min-w-0">
                    <textarea
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        placeholder="Share your thoughts..."
                        aria-label="Dialog text"
                        className="mt-2 min-h-[180px] w-full resize-none border-none bg-transparent p-0 text-xl leading-relaxed text-foreground outline-none placeholder:text-muted-foreground"
                        autoFocus
                    />

                    {imagePreview && (
                        <div className="relative mt-4 overflow-hidden rounded-2xl border border-border">
                            <img src={imagePreview} alt="Preview" className="w-full max-h-[60vh] object-cover" />
                            <button
                                onClick={removeImage}
                                aria-label="Remove image"
                                className="pressable absolute right-2 top-2 rounded-full border border-white/10 bg-black/70 p-2 text-white hover:bg-black"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* Footer / Keyboard Accessory View */}
            <div className="sticky bottom-0 z-10 border-t border-border bg-background p-3">
                <div className="mx-auto flex max-w-[46rem] items-center gap-4 text-primary">
                    <input
                        type="file"
                        ref={fileInputRef}
                        className="hidden"
                        accept="image/*"
                        onChange={handleFileChange}
                    />
                    <button
                        onClick={() => fileInputRef.current?.click()}
                        aria-label="Add an image"
                        className="icon-button pressable -ml-2"
                    >
                        <ImageIcon className="w-6 h-6" />
                    </button>
                </div>
            </div>
        </div>
    );
}
