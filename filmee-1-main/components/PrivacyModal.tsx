import React from 'react';
import { X } from 'lucide-react';
import { Button, Modal, ModalContent } from './ui';

interface PrivacyModalProps {
    isOpen: boolean;
    onClose: () => void;
}

export function PrivacyModal({ isOpen, onClose }: PrivacyModalProps) {
    return (
        <Modal isOpen={isOpen} onClose={onClose} className="max-w-2xl" ariaLabel="Privacy Policy">
            <ModalContent className="flex max-h-[min(86dvh,var(--visual-viewport-height))] w-full flex-col overflow-hidden border-border bg-card text-foreground">
                <div className="flex shrink-0 items-center justify-between border-b border-border bg-muted/40 px-5 py-3">
                    <h2 className="text-xl font-bold text-foreground">Privacy Policy</h2>
                    <button type="button" onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-label="Close privacy policy">
                        <X className="h-5 w-5" aria-hidden="true" />
                    </button>
                </div>

                <div data-privacy-policy-content className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-5 text-sm leading-relaxed text-foreground/80 sm:p-6">
                    <p className="text-xs text-muted-foreground">Last updated: October 7, 2026</p>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">Introduction</h3>
                        <p>Filmee ("we," "our," or "us") is a Canadian social cinema platform available to users in Canada, India and other countries through our website and applications (the "Platform"). This Privacy Policy explains how we collect, use, share and protect information when you use Filmee.</p>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">Information we collect</h3>
                        <ul className="list-disc space-y-2 pl-5">
                            <li><strong className="text-foreground">Account information:</strong> Your email address, display name, username and authentication information. You may also provide a profile photo and biography. Authentication credentials are managed through Firebase Authentication.</li>
                            <li><strong className="text-foreground">Content and activity:</strong> Reviews, posts, replies, uploaded images, ratings, movie lists and collections, along with likes, reposts, follows and reports you submit.</li>
                            <li><strong className="text-foreground">Technical information:</strong> Information such as browser or device type, IP address, service logs, usage and performance measurements needed to operate, secure and improve the Platform.</li>
                        </ul>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">Cookies and local storage</h3>
                        <p>We use cookies and similar browser storage to keep you signed in, remember preferences, save drafts and cache content so Filmee loads quickly. Google Analytics, provided through Firebase, helps us understand usage and performance. You can manage cookies and stored data through your browser settings; restricting them may affect sign-in or other features.</p>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">How we use your information</h3>
                        <ul className="list-disc space-y-1 pl-5">
                            <li>Create and manage your account, authenticate you and provide Platform features.</li>
                            <li>Display your profile and content, connect you with other members and provide notifications.</li>
                            <li>Respond to support requests and communicate about your account or service changes.</li>
                            <li>Improve reliability, performance and the experience of using Filmee.</li>
                            <li>Prevent abuse, investigate reports, enforce Platform rules and meet legal obligations.</li>
                        </ul>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">Public content and sharing</h3>
                        <p>Your username, display name, profile photo, biography and content you publish may be visible to other members and visitors. Other people may copy or share public content. Your account email and authentication credentials are not part of your public profile.</p>
                        <p className="mt-2">We do not sell your personal information. We share information with service providers as needed to operate Filmee, when you ask us to, when required by law or legal process, or when necessary to protect the rights, safety and security of Filmee and its users.</p>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">Third-party services</h3>
                        <p>Filmee uses Google Firebase for authentication, database services, uploaded media and analytics, and Vercel for website hosting and delivery. Movie information and artwork are supplied by The Movie Database (TMDB). These providers may process technical information or the data necessary to deliver their services under their own privacy policies.</p>
                        <p className="mt-2">External links and embedded media may connect you to services operated by others. Their privacy policies apply when you use those services.</p>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">Content deletion and retention</h3>
                        <p>We keep information for as long as needed to provide Filmee and fulfill the purposes described in this policy. Deleting a review, post or reply removes it from the Platform. Copies shared by others may remain outside our control. Some related information may be retained where needed for security, resolving reports, legal obligations or in service backups, rather than being removed immediately.</p>
                        <p className="mt-2">Deleting content does not prevent us from investigating reported abuse or taking action for violations of Platform rules.</p>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">Account deletion</h3>
                        <p>You can delete your account through your profile settings or contact <a href="mailto:teamfilmee@gmail.com" className="rounded-sm text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">teamfilmee@gmail.com</a> for help or a deletion request. We may need to verify that you own the account before acting on a request.</p>
                        <p className="mt-2">Deleting your account removes your sign-in account, profile and reviews. Limited information may remain where necessary for legal or security purposes or in backups. Contact us about any remaining information you want removed.</p>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">Data storage and security</h3>
                        <p>We use authentication, access controls and other technical safeguards to protect information against unauthorized access, alteration or disclosure. No internet transmission or electronic storage system is completely secure. Our service providers may process or store information in countries other than your own.</p>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">Your rights</h3>
                        <p>Your privacy rights depend on the laws that apply to you, including Canadian federal and provincial privacy laws and Indian data protection laws, where applicable. These may include access to, correction of or deletion of your personal information, withdrawal of consent where processing relies on it, and the right to raise a privacy concern with us or the relevant regulator. Nothing in this policy limits rights that applicable law guarantees you.</p>
                        <p className="mt-2">You can edit your profile and delete your content using available account controls. For other requests, email us. We may verify your identity and retain information when required by law. Withdrawing consent may affect our ability to provide some features.</p>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">Children's information</h3>
                        <p>If you believe a child has provided personal information without the consent required by applicable law, please contact us so we can investigate and take appropriate action.</p>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">Changes to this policy</h3>
                        <p>We may update this policy as Filmee evolves. We will publish the revised policy and update the date above. Where required, we will notify you of material changes.</p>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">Contact us</h3>
                        <p>For questions, concerns or requests about this policy or your personal information, contact the Filmee team at <a href="mailto:teamfilmee@gmail.com" className="rounded-sm text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">teamfilmee@gmail.com</a>.</p>
                    </section>
                </div>

                <div className="flex shrink-0 justify-end border-t border-border bg-muted/40 p-4">
                    <Button type="button" onClick={onClose} variant="outline" className="min-h-11 rounded-full border-border px-8">Done</Button>
                </div>
            </ModalContent>
        </Modal>
    );
}
