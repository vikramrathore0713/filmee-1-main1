import React from 'react';
import { X } from 'lucide-react';
import { Button, Modal, ModalContent } from './ui';

interface TermsModalProps {
    isOpen: boolean;
    onClose: () => void;
}

export function TermsModal({ isOpen, onClose }: TermsModalProps) {
    return (
        <Modal isOpen={isOpen} onClose={onClose} className="max-w-2xl" ariaLabel="Terms of Service">
            <ModalContent className="flex max-h-[min(86dvh,var(--visual-viewport-height))] w-full flex-col overflow-hidden border-border bg-card text-foreground">
                <div className="flex shrink-0 items-center justify-between border-b border-border bg-muted/40 px-5 py-3">
                    <h2 className="text-xl font-bold text-foreground">Terms of Service</h2>
                    <button type="button" onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-label="Close terms of service">
                        <X className="h-5 w-5" aria-hidden="true" />
                    </button>
                </div>

                <div data-terms-content className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-5 text-sm leading-relaxed text-foreground/80 sm:p-6">
                    <p className="text-xs text-muted-foreground">Last updated: October 7, 2026</p>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">1. Acceptance of terms</h3>
                        <p>Welcome to Filmee, a Canadian social cinema platform for users in Canada, India and other countries. These Terms of Service ("Terms") govern your use of our website and applications (the "Platform"). By accessing or using Filmee, you agree to these Terms. If you do not agree, please do not use the Platform.</p>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">2. Description of service</h3>
                        <p>Filmee is a social cinema platform for discovering films and shows, keeping a cinema journal, writing reviews, building movie lists and collections, and discussing entertainment with other members. Information and opinions on Filmee are provided for discovery, commentary and discussion.</p>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">3. Accounts and eligibility</h3>
                        <p>You must be at least 18 years old, or have consent from your parent or legal guardian and meet any minimum age required by applicable law. By using Filmee, you confirm that you meet these requirements.</p>
                        <p className="mt-2">Provide accurate account information, keep your login credentials secure and do not impersonate others. You are responsible for activity on your account. Contact us promptly if you suspect unauthorized access.</p>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">4. Content and intellectual property</h3>
                        <p>Movie titles, artwork, posters, logos and other third-party materials belong to their respective owners. Filmee does not claim ownership of them. They are displayed for identification, information, criticism and discussion through authorized sources or as otherwise permitted by law. Any reliance on fair dealing under Canada's Copyright Act or India's Copyright Act, 1957, is subject to the conditions of the applicable law; these Terms do not grant permission to use someone else's work.</p>
                        <p className="mt-2">Filmee's original branding, design and software belong to Filmee or its licensors. You may use the Platform for its intended features, but may not misuse our branding or copy protected materials without permission or a lawful basis.</p>
                        <p className="mt-2">Filmee does not promote or support piracy. Do not upload pirated works, share links to unauthorized downloads or streams, or use the Platform to facilitate copyright infringement. Use legitimate cinemas, streaming services and distributors.</p>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">5. User conduct</h3>
                        <p>Use Filmee lawfully and respect other members. You must not:</p>
                        <ul className="mt-2 list-disc space-y-1 pl-5">
                            <li>Post illegal content or infringe another person's privacy or intellectual property rights.</li>
                            <li>Harass, threaten or abuse others, promote violence or post hate speech.</li>
                            <li>Share pirated content or links to unauthorized copies.</li>
                            <li>Post spam, engage in fraud, impersonate others or manipulate engagement.</li>
                            <li>Bypass security controls, access accounts without authorization or disrupt the Platform.</li>
                            <li>Violate applicable community rules or moderation instructions.</li>
                        </ul>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">6. User-generated content</h3>
                        <p>You are responsible for reviews, posts, replies, images and other content you submit. You must own it or have the rights needed to share it, and it must comply with these Terms and applicable law.</p>
                        <p className="mt-2">You retain ownership of your content. By submitting it, you give Filmee a non-exclusive, worldwide, royalty-free license to store, reproduce, display and distribute it as needed to operate the Platform and its sharing features. This does not transfer ownership to us. Deletion and any limited retention are described in our Privacy Policy.</p>
                        <p className="mt-2">Members' opinions are their own. We do not endorse every review or guarantee the accuracy of user-submitted content.</p>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">7. Moderation and account restrictions</h3>
                        <p>We may remove content or temporarily or permanently restrict accounts for illegal activity, abuse, spam, security threats or violations of these Terms. Urgent action may be taken without advance warning. Deleting content does not prevent investigation of a reported violation.</p>
                        <p className="mt-2">You can update your profile or delete your account through available account controls, or contact us for help. We may retain limited records when necessary for legal compliance, security or investigating abuse, subject to applicable law and our Privacy Policy. To question a moderation decision, email us.</p>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">8. Third-party services</h3>
                        <p>Movie data, external links and embedded media may be provided by third parties. Their own terms and privacy policies apply when you use their services. Filmee does not control third-party availability or content.</p>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">9. Availability and liability</h3>
                        <p>Filmee is provided on an "as is" and "as available" basis to the extent permitted by law. We work to maintain the Platform but cannot guarantee uninterrupted access, error-free information or complete security. Features may change or become unavailable.</p>
                        <p className="mt-2">To the extent permitted by law, Filmee is not liable for indirect or consequential losses arising from your use of the Platform. Nothing in these Terms excludes liability or limits consumer rights that cannot lawfully be excluded or limited.</p>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">10. Changes to these terms</h3>
                        <p>We may update these Terms to reflect changes in Filmee, business practices or legal requirements. Revised Terms will be published with an updated date, and we will provide notice where required by law. Continued use after the revised Terms take effect means you accept them. If you do not agree, stop using the Platform.</p>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">11. Governing law and disputes</h3>
                        <p>Filmee is based in Canada. These Terms are governed by applicable Canadian law, including federal and relevant provincial or territorial law. If you use Filmee in India, applicable Indian laws and mandatory consumer and data protection rights also remain protected. Nothing in these Terms removes mandatory rights or legal protections in the country where you live.</p>
                        <p className="mt-2">Please contact us first about a dispute so we can try to resolve it. Disputes that cannot be resolved will be handled by courts with competent jurisdiction under applicable law. These Terms do not require users to give up a local court or regulatory remedy available to them by law.</p>
                    </section>
                    <section>
                        <h3 className="mb-2 text-lg font-semibold text-foreground">12. Contact us</h3>
                        <p>For questions about these Terms, copyright concerns or account issues, contact the Filmee team at <a href="mailto:teamfilmee@gmail.com" className="rounded-sm text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">teamfilmee@gmail.com</a>.</p>
                    </section>
                </div>

                <div className="flex shrink-0 justify-end border-t border-border bg-muted/40 p-4">
                    <Button type="button" onClick={onClose} variant="outline" className="min-h-11 rounded-full border-border px-8">Done</Button>
                </div>
            </ModalContent>
        </Modal>
    );
}
