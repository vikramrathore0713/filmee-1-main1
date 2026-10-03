import React from 'react';
import { X } from 'lucide-react';
import { Button, Modal, ModalContent } from './ui';

interface TermsModalProps {
    isOpen: boolean;
    onClose: () => void;
}

export function TermsModal({ isOpen, onClose }: TermsModalProps) {
    return (
        <Modal isOpen={isOpen} onClose={onClose} className="max-w-2xl" ariaLabel="Terms and Conditions">
            <ModalContent className="flex max-h-[min(86dvh,var(--visual-viewport-height))] w-full flex-col overflow-hidden border-border bg-card text-foreground">

                {/* Header */}
                <div className="p-4 border-b border-border flex items-center justify-between bg-muted/40">
                    <h2 className="text-xl font-bold text-foreground">Terms and Conditions</h2>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-2 hover:bg-muted rounded-full transition-colors text-muted-foreground hover:text-foreground"
                        aria-label="Close terms and conditions"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6 text-foreground/80 space-y-6 text-sm leading-relaxed">
                    <p className="text-muted-foreground text-xs">Last updated: December 2nd, 2025</p>

                    <p>
                        Please read these Terms and Conditions ("Terms", "Terms and Conditions") carefully before using the FILMEE mobile application (the "Service") operated by FILMEE ("us", "we", or "our").
                    </p>

                    <p>
                        Your access to and use of the Service is conditioned on your acceptance of and compliance with these Terms. These Terms apply to all visitors, users, and others who access or use the Service.
                    </p>

                    <p>
                        By accessing or using the Service you agree to be bound by these Terms. If you disagree with any part of the terms, then you may not access the Service.
                    </p>

                    <section>
                        <h3 className="text-foreground font-semibold text-lg mb-2">1. Accounts</h3>
                        <p>
                            When you create an account with FILMEE, you must provide us with information that is accurate, complete, and current at all times. Failure to do so constitutes a breach of the Terms, which may result in immediate termination of your account on our Service.
                        </p>
                        <p className="mt-2">
                            You are responsible for safeguarding the password that you use to access the Service and for any activities or actions under your password, whether your password is with our Service or a third-party service.
                        </p>
                        <p className="mt-2">
                            You agree not to disclose your password to any third party. You must notify us immediately upon becoming aware of any breach of security or unauthorized use of your account.
                        </p>
                    </section>

                    <section>
                        <h3 className="text-foreground font-semibold text-lg mb-2">2. Intellectual Property</h3>
                        <p>
                            The Service and its original content (excluding Content provided by users), features, and functionality are and will remain the exclusive property of FILMEE and its licensors. The Service is protected by copyright, trademark, and other laws of both the Canada and foreign countries. Our trademarks and trade dress may not be used in connection with any product or service without the prior written consent of FILMEE.
                        </p>
                    </section>

                    <section>
                        <h3 className="text-foreground font-semibold text-lg mb-2">3. Links To Other Web Sites</h3>
                        <p>
                            Our Service may contain links to third-party web sites or services that are not owned or controlled by FILMEE.
                        </p>
                        <p className="mt-2">
                            FILMEE has no control over, and assumes no responsibility for, the content, privacy policies, or practices of any third-party web sites or services. You further acknowledge and agree that FILMEE shall not be responsible or liable, directly or indirectly, for any damage or loss caused or alleged to be caused by or in connection with the use of or reliance on any such content, goods, or services available on or through any such web sites or services.
                        </p>
                        <p className="mt-2">
                            We strongly advise you to read the terms and conditions and privacy policies of any third-party web sites or services that you visit.
                        </p>
                    </section>

                    <section>
                        <h3 className="text-foreground font-semibold text-lg mb-2">4. Termination</h3>
                        <p>
                            We may terminate or suspend access to our Service immediately, without prior notice or liability, for any reason whatsoever, including without limitation if you breach the Terms.
                        </p>
                        <p className="mt-2">
                            All provisions of the Terms which by their nature should survive termination shall survive termination, including, without limitation, ownership provisions, warranty disclaimers, indemnity, and limitations of liability.
                        </p>
                        <p className="mt-2">
                            Upon termination, your right to use the Service will immediately cease. If you wish to terminate your account, you may simply discontinue using the Service.
                        </p>
                    </section>

                    <section>
                        <h3 className="text-foreground font-semibold text-lg mb-2">5. Limitation of Liability</h3>
                        <p>
                            In no event shall FILMEE, nor its directors, employees, partners, agents, suppliers, or affiliates, be liable for any indirect, incidental, special, consequential, or punitive damages, including without limitation, loss of profits, data, use, goodwill, or other intangible losses, resulting from (i) your access to or use of or inability to access or use the Service; (ii) any conduct or content of any third party on the Service; (iii) any content obtained from the Service; and (iv) unauthorized access, use, or alteration of your transmissions or content, whether based on warranty, contract, tort (including negligence), or any other legal theory, whether or not we have been informed of the possibility of such damage, and even if a remedy set forth herein is found to have failed of its essential purpose.
                        </p>
                    </section>

                    <section>
                        <h3 className="text-foreground font-semibold text-lg mb-2">6. Disclaimer</h3>
                        <p>
                            Your use of the Service is at your sole risk. The Service is provided on an "AS IS" and "AS AVAILABLE" basis. The Service is provided without warranties of any kind, whether express or implied, including, but not limited to, implied warranties of merchantability, fitness for a particular purpose, non-infringement, or course of performance.
                        </p>
                        <p className="mt-2">
                            FILMEE does not warrant that a) the Service will function uninterrupted, secure, or available at any particular time or location; b) any errors or defects will be corrected; c) the Service is free of viruses or other harmful components; or d) the results of using the Service will meet your requirements.
                        </p>
                    </section>

                    <section>
                        <h3 className="text-foreground font-semibold text-lg mb-2">7. Governing Law</h3>
                        <p>
                            These Terms shall be governed and construed in accordance with the laws of Canada, without regard to its conflict of law provisions.
                        </p>
                        <p className="mt-2">
                            Our failure to enforce any right or provision of these Terms will not be considered a waiver of those rights. If any provision of these Terms is held to be invalid or unenforceable by a court, the remaining provisions of these Terms will remain in effect. These Terms constitute the entire agreement between us regarding our Service, and supersede and replace any prior agreements we might have between us regarding the Service.
                        </p>
                    </section>

                    <section>
                        <h3 className="text-foreground font-semibold text-lg mb-2">8. Changes</h3>
                        <p>
                            We reserve the right, at our sole discretion, to modify or replace these Terms at any time. If a revision is material we will try to provide at least 30 days notice prior to any new terms taking effect. What constitutes a material change will be determined at our sole discretion.
                        </p>
                        <p className="mt-2">
                            By continuing to access or use our Service after those revisions become effective, you agree to be bound by the revised terms. If you do not agree to the new terms, please stop using the Service.
                        </p>
                    </section>

                    <section>
                        <h3 className="text-foreground font-semibold text-lg mb-2">9. Contact Us</h3>
                        <p>
                            If you have any questions about these Terms, please contact us:
                        </p>
                        <p className="mt-2">
                            By email: teamfilmee@gmail.com
                        </p>
                    </section>
                </div>

                {/* Footer */}
                <div className="p-4 border-t border-border bg-muted/40 flex justify-end">
                    <Button
                        type="button"
                        onClick={onClose}
                        variant="outline"
                        className="border-border bg-muted text-foreground hover:bg-muted/75 font-bold rounded-full px-8"
                    >
                        Back to Sign Up
                    </Button>
                </div>
            </ModalContent>
        </Modal>
    );
}
