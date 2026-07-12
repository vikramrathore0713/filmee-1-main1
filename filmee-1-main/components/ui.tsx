import React, { forwardRef } from "react";
import { Dialog as HeadlessDialog } from "@headlessui/react";
import { X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";

// --- UTILS ---
export function cn(...classes: (string | undefined | null | false)[]) {
  return classes.filter(Boolean).join(" ");
}

// --- BUTTON ---
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "destructive" | "outline" | "secondary" | "ghost" | "link" | "primary";
  size?: "default" | "sm" | "lg" | "icon";
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "default", ...props }, ref) => {
    const variants = {
      default: "border border-primary bg-primary text-primary-foreground shadow-sm hover:bg-primary/90",
      destructive: "border border-red-400/30 bg-red-500 text-white shadow-lg shadow-red-500/15 hover:bg-red-500/90",
      outline: "border border-border bg-surface text-foreground shadow-sm hover:border-primary/25 hover:bg-muted",
      secondary: "border border-border/80 bg-muted text-foreground hover:bg-muted/80",
      ghost: "border border-transparent text-muted-foreground hover:border-border hover:bg-muted hover:text-foreground",
      link: "text-primary underline-offset-4 hover:underline",
      primary: "border border-blue-600 bg-blue-600 text-white shadow-sm hover:bg-blue-500",
    };
    const sizes = {
      default: "h-11 px-4 py-2",
      sm: "h-9 rounded-xl px-3.5",
      lg: "h-12 rounded-2xl px-8",
      icon: "h-11 w-11 rounded-full",
    };
    return (
      <button
        className={cn(
          "pressable inline-flex items-center justify-center whitespace-nowrap rounded-xl text-sm font-bold tracking-[-0.01em] ring-offset-background focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50",
          variants[variant],
          sizes[size],
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

// --- INPUT ---
export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-11 w-full rounded-xl border border-border bg-surface px-4 py-2 text-base text-foreground shadow-sm ring-offset-background transition-[border-color,box-shadow,background-color] duration-150 file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground/70 focus-visible:border-primary/55 focus-visible:bg-surface-raised focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/10 disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

// --- TEXTAREA ---
export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        className={cn(
          "flex min-h-[96px] w-full rounded-xl border border-border bg-surface px-4 py-3 text-base text-foreground shadow-sm ring-offset-background transition-[border-color,box-shadow,background-color] duration-150 placeholder:text-muted-foreground/70 focus-visible:border-primary/55 focus-visible:bg-surface-raised focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/10 disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Textarea.displayName = "Textarea";

// --- CARD ---
export const Card = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn("cinema-card text-card-foreground", className)} {...props} />
));
Card.displayName = "Card";

export const CardHeader = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn("flex flex-col space-y-1.5 p-6", className)} {...props} />
));
CardHeader.displayName = "CardHeader";

export const CardTitle = forwardRef<HTMLParagraphElement, React.HTMLAttributes<HTMLHeadingElement>>(({ className, ...props }, ref) => (
  <h3 ref={ref} className={cn("text-2xl font-semibold leading-none tracking-tight", className)} {...props} />
));
CardTitle.displayName = "CardTitle";

export const CardDescription = forwardRef<HTMLParagraphElement, React.HTMLAttributes<HTMLParagraphElement>>(({ className, ...props }, ref) => (
  <p ref={ref} className={cn("text-sm text-muted-foreground", className)} {...props} />
));
CardDescription.displayName = "CardDescription";

export const CardContent = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn("p-6 pt-0", className)} {...props} />
));
CardContent.displayName = "CardContent";

export const CardFooter = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn("flex items-center p-6 pt-0", className)} {...props} />
));
CardFooter.displayName = "CardFooter";

// --- BADGE ---
export const Badge = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement> & { variant?: "default" | "secondary" | "outline" }>(
  ({ className, variant = "default", ...props }, ref) => {
    const variants = {
      default: "border-transparent bg-primary text-primary-foreground hover:bg-primary/80",
      secondary: "border-transparent bg-muted text-foreground hover:bg-muted/80",
      outline: "text-foreground border border-border",
    };
    return (
      <div ref={ref} className={cn("inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-extrabold tracking-wide transition-colors focus:outline-none focus:ring-2 focus:ring-primary/30 focus:ring-offset-2", variants[variant], className)} {...props} />
    );
  }
);
Badge.displayName = "Badge";

// --- MODAL ---
interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  children?: React.ReactNode;
  className?: string;
  fullScreen?: boolean;
  ariaLabel?: string;
}

export function Modal({
  isOpen,
  onClose,
  children,
  className,
  fullScreen,
  ariaLabel = "Dialog",
}: ModalProps) {
  React.useEffect(() => {
    if (!isOpen) return;

    const originalOverflow = document.body.style.overflow;
    const originalPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;

    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) document.body.style.paddingRight = `${scrollbarWidth}px`;

    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.paddingRight = originalPaddingRight;
    };
  }, [isOpen]);

  return (
    <AnimatePresence>
      {isOpen && (
        <HeadlessDialog
          static
          open={isOpen}
          onClose={onClose}
          aria-label={ariaLabel}
          className="relative z-[9999]"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] bg-[#05060a]/72 backdrop-blur-md"
            onClick={onClose}
            aria-hidden="true"
          />
          <div className={cn("pointer-events-none fixed inset-0 z-[9999] flex items-center justify-center", fullScreen ? "p-0" : "p-4")}>
            <HeadlessDialog.Panel
              className={cn("pointer-events-auto relative w-full", className, fullScreen && "h-full")}
            >
              <motion.div
                initial={fullScreen ? { opacity: 0, y: 20 } : { opacity: 0, scale: 0.96, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={fullScreen ? { opacity: 0, y: 20 } : { opacity: 0, scale: 0.96, y: 20 }}
                transition={{ type: "spring", stiffness: 360, damping: 32 }}
                className="h-full w-full"
              >
                {children}
              </motion.div>
            </HeadlessDialog.Panel>
          </div>
        </HeadlessDialog>
      )}
    </AnimatePresence>
  );
}

export function ModalContent({ children, className, onClose }: { children?: React.ReactNode; className?: string; onClose?: () => void }) {
  return (
    <Card className={cn("overflow-hidden border border-white/10 shadow-[0_28px_100px_rgba(0,0,0,0.45)] max-h-[90vh] flex flex-col", className)}>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="pressable absolute right-3 top-3 z-50 flex h-11 w-11 items-center justify-center rounded-full border border-border bg-background/90 text-foreground shadow-sm backdrop-blur-xl hover:bg-muted sm:right-4 sm:top-4"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
      {children}
    </Card>
  );
}

// --- AVATAR ---
export const Avatar = forwardRef<HTMLImageElement, React.ImgHTMLAttributes<HTMLImageElement>>(({ className, ...props }, ref) => (
  <img
    ref={ref}
    className={cn("h-10 w-10 rounded-full border border-border object-cover shadow-sm ring-2 ring-background", className)}
    {...props}
  />
));
Avatar.displayName = "Avatar";
