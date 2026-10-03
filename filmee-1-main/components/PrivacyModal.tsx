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

                {/* Header */}
                <div className="p-4 border-b border-border flex items-center justify-between bg-muted/40">
                    <h2 className="text-xl font-bold text-foreground">Privacy Policy</h2>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-2 hover:bg-muted rounded-full transition-colors text-muted-foreground hover:text-foreground"
                        aria-label="Close privacy policy"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6 text-foreground/80 space-y-6 text-sm leading-relaxed">
                    <p className="text-muted-foreground text-xs">Last updated: December 2nd, 2025</p>

                    <p>
                        FILMEE operates the FILMEE mobile application (the "Service").
                    </p>

                    <p>
                        This page informs you of our policies regarding the collection, use, and disclosure of Personal Information when you use our Service.
                    </p>

                    <p>
                        We use your data to provide and improve the Service. By using the Service, you agree to the collection and use of information in accordance with this policy.
                    </p>

                    <section>
                        <h3 className="text-foreground font-semibold text-lg mb-2">1. Information Collection And Use</h3>
                        <p>
                            We collect several different types of information for various purposes to provide and improve our Service to you.
                        </p>
                        <h4 className="text-foreground font-medium mt-4 mb-2">Types of Data Collected</h4>
                        <h5 className="text-slate-200 font-medium mt-2 mb-1">Personal Data</h5>
                        <p>
                            While using our Service, we may ask you to provide us with certain personally identifiable information that can be used to contact or identify you ("Personal Data"). Personally identifiable information may include, but is not limited to:
                        </p>
                        <ul className="list-disc pl-5 mt-2 space-y-1">
                            <li>Email address</li>
                            <li>First name and last name</li>
                            <li>Cookies and Usage Data</li>
                        </ul>

                        <h5 className="text-slate-200 font-medium mt-4 mb-1">Usage Data</h5>
                        <p>
                            When you access the Service by or through a mobile device, we may collect certain information automatically, including, but not limited to, the type of mobile device you use, your mobile device unique ID, the IP address of your mobile device, your mobile operating system, the type of mobile Internet browser you use, unique device identifiers and other diagnostic data ("Usage Data").
                        </p>
                    </section>

                    <section>
                        <h3 className="text-foreground font-semibold text-lg mb-2">2. Use of Data</h3>
                        <p>FILMEE uses the collected data for various purposes:</p>
                        <ul className="list-disc pl-5 mt-2 space-y-1">
                            <li>To provide and maintain the Service</li>
                            <li>To notify you about changes to our Service</li>
                            <li>To allow you to participate in interactive features of our Service when you choose to do so</li>
                            <li>To provide customer care and support</li>
                            <li>To provide analysis or valuable information so that we can improve the Service</li>
                            <li>To monitor the usage of the Service</li>
                            <li>To detect, prevent and address technical issues</li>
                        </ul>
                    </section>

                    <section>
                        <h3 className="text-foreground font-semibold text-lg mb-2">3. Transfer Of Data</h3>
                        <p>
                            Your information, including Personal Data, may be transferred to — and maintained on — computers located outside of your state, province, country, or other governmental jurisdiction where the data protection laws may differ than those from your jurisdiction.
                        </p>
                        <p className="mt-2">
                            If you are located outside Canada and choose to provide information to us, please note that we transfer the data, including Personal Data, to Canada and process it there.
                        </p>
                        <p className="mt-2">
                            Your consent to this Privacy Policy followed by your submission of such information represents your agreement to that transfer.
                        </p>
                        <p className="mt-2">
                            FILMEE will take all steps reasonably necessary to ensure that your data is treated securely and in accordance with this Privacy Policy and no transfer of your Personal Data will take place to an organization or a country unless there are adequate controls in place including the security of your data and other personal information.
                        </p>
                    </section>

                    <section>
                        <h3 className="text-foreground font-semibold text-lg mb-2">4. Disclosure Of Data</h3>
                        <h4 className="text-foreground font-medium mt-2 mb-2">Legal Requirements</h4>
                        <p>
                            FILMEE may disclose your Personal Data in the good faith belief that such action is necessary to:
                        </p>
                        <ul className="list-disc pl-5 mt-2 space-y-1">
                            <li>To comply with a legal obligation</li>
                            <li>To protect and defend the rights or property of FILMEE</li>
                            <li>To prevent or investigate possible wrongdoing in connection with the Service</li>
                            <li>To protect the personal safety of users of the Service or the public</li>
                            <li>To protect against legal liability</li>
                        </ul>
                    </section>

                    <section>
                        <h3 className="text-foreground font-semibold text-lg mb-2">5. Security Of Data</h3>
                        <p>
                            The security of your data is important to us, but remember that no method of transmission over the Internet, or method of electronic storage is 100% secure. While we strive to use commercially acceptable means to protect your Personal Data, we cannot guarantee its absolute security.
                        </p>
                    </section>

                    <section>
                        <h3 className="text-foreground font-semibold text-lg mb-2">6. Service Providers</h3>
                        <p>
                            We may employ third party companies and individuals to facilitate our Service ("Service Providers"), to provide the Service on our behalf, to perform Service-related services or to assist us in analyzing how our Service is used.
                        </p>
                        <p className="mt-2">
                            These third parties have access to your Personal Data only to perform these tasks on our behalf and are obligated not to disclose or use it for any other purpose.
                        </p>
                    </section>

                    <section>
                        <h3 className="text-foreground font-semibold text-lg mb-2">7. Links To Other Sites</h3>
                        <p>
                            Our Service may contain links to other sites that are not operated by us. If you click on a third party link, you will be directed to that third party's site. We strongly advise you to review the Privacy Policy of every site you visit.
                        </p>
                        <p className="mt-2">
                            We have no control over and assume no responsibility for the content, privacy policies or practices of any third party sites or services.
                        </p>
                    </section>

                    <section>
                        <h3 className="text-foreground font-semibold text-lg mb-2">8. Children's Privacy</h3>
                        <p>
                            Our Service does not address anyone under the age of 13 ("Children").
                        </p>
                        <p className="mt-2">
                            We do not knowingly collect personally identifiable information from anyone under the age of 13. If you are a parent or guardian and you are aware that your Children has provided us with Personal Data, please contact us. If we become aware that we have collected Personal Data from children without verification of parental consent, we take steps to remove that information from our servers.
                        </p>
                    </section>

                    <section>
                        <h3 className="text-foreground font-semibold text-lg mb-2">9. Changes To This Privacy Policy</h3>
                        <p>
                            We may update our Privacy Policy from time to time. We will notify you of any changes by posting the new Privacy Policy on this page.
                        </p>
                        <p className="mt-2">
                            We will let you know via email and/or a prominent notice on our Service, prior to the change becoming effective and update the "effective date" at the top of this Privacy Policy.
                        </p>
                        <p className="mt-2">
                            You are advised to review this Privacy Policy periodically for any changes. Changes to this Privacy Policy are effective when they are posted on this page.
                        </p>
                    </section>

                    <section>
                        <h3 className="text-foreground font-semibold text-lg mb-2">10. Contact Us</h3>
                        <p>
                            If you have any questions about this Privacy Policy, please contact us:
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
