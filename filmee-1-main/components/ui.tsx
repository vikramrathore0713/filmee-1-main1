import React, { forwardRef } from "react";
import { Dialog as HeadlessDialog } from "@headlessui/react";
import { X } from "lucide-react";
import { AnimatePresence, motion, useDragControls, useReducedMotion } from "framer-motion";
import { useRouteVisible } from './RouteVisibility';
import { syncVisualViewportCssVariables } from "../utils/visualViewport";
import { recordScrollDiagnostic } from '../utils/scrollDiagnostics';

interface ScrollLockSnapshot {
  scrollY: number;
  body: Partial<Record<'overflow' | 'position' | 'top' | 'right' | 'left' | 'width' | 'paddingRight', string>>;
  rootOverflow: string;
  rootOverscrollBehavior: string;
  viewportHeight: string;
  viewportOffsetTop: string;
}

let modalLockDepth = 0;
let modalSequence = 0;
const modalHistoryStack: number[] = [];
const pendingProgrammaticModalPops = new Set<number>();
const pendingModalPopRestores = new Map<number, () => void>();
let modalPopSequence = 0;
let currentPopIsProgrammatic = false;
let scrollLockSnapshot: ScrollLockSnapshot | null = null;
let removeViewportListeners: (() => void) | null = null;
let scrollLockGeneration = 0;
let scrollIntentVersion = 0;

// A fixed body reports window.scrollY = 0 on mobile browsers. Consumers must
// use the pre-lock position instead of treating that temporary value as a move.
export function getDocumentScrollPosition() {
  return scrollLockSnapshot?.scrollY ?? window.scrollY;
}

export function isDocumentScrollLocked() {
  return modalLockDepth > 0;
}

if (typeof window !== 'undefined') {
  const recordScrollIntent = () => { scrollIntentVersion += 1; };
  window.addEventListener('pointerdown', recordScrollIntent, { passive: true });
  window.addEventListener('touchmove', recordScrollIntent, { passive: true });
  window.addEventListener('wheel', recordScrollIntent, { passive: true });
  window.addEventListener('keydown', recordScrollIntent);
  // Mark programmatic sentinel removal before per-modal popstate listeners run.
  // This prevents a newly opened or underlying modal from treating the delayed
  // history.back() event as the user's Android Back gesture.
  window.addEventListener('popstate', () => {
    const token = pendingProgrammaticModalPops.values().next().value as number | undefined;
    if (token === undefined) return;
    pendingProgrammaticModalPops.delete(token);
    const restore = pendingModalPopRestores.get(token);
    pendingModalPopRestores.delete(token);
    if (restore) window.requestAnimationFrame(restore);
    currentPopIsProgrammatic = true;
    window.setTimeout(() => {
      currentPopIsProgrammatic = false;
    }, 0);
  }, true);
}

function removeModalHistoryEntry(restore?: () => void) {
  modalPopSequence += 1;
  const token = modalPopSequence;
  pendingProgrammaticModalPops.add(token);
  if (restore) pendingModalPopRestores.set(token, restore);
  window.setTimeout(() => {
    pendingProgrammaticModalPops.delete(token);
    pendingModalPopRestores.delete(token);
  }, 1000);
  window.history.back();
}

function preventBackgroundTouchMove(event: TouchEvent) {
  const target = event.target;
  if (target instanceof Element && target.closest('[data-modal-scroll]')) return;
  event.preventDefault();
}

export function lockDocumentScroll({ fixBody = true }: { fixBody?: boolean } = {}) {
  recordScrollDiagnostic('DOCUMENT_LOCK', { fixBody, depth: modalLockDepth, snapshotScroll: scrollLockSnapshot?.scrollY });
  modalLockDepth += 1;
  if (modalLockDepth > 1) return;
  scrollLockGeneration += 1;

  const body = document.body;
  const root = document.documentElement;
  const scrollY = window.scrollY;
  scrollLockSnapshot = {
    scrollY,
    body: {
      overflow: body.style.overflow,
      position: body.style.position,
      top: body.style.top,
      right: body.style.right,
      left: body.style.left,
      width: body.style.width,
      paddingRight: body.style.paddingRight,
    },
    rootOverflow: root.style.overflow,
    rootOverscrollBehavior: root.style.overscrollBehavior,
    viewportHeight: root.style.getPropertyValue('--visual-viewport-height'),
    viewportOffsetTop: root.style.getPropertyValue('--visual-viewport-offset-top'),
  };

  const scrollbarWidth = window.innerWidth - root.clientWidth;
  // A route stack keeps its live document and sticky headers in their exact
  // viewport position. Root overflow + touch containment lock that background
  // without changing the sticky containing block. Dialogs retain their existing
  // fixed-body strategy by default.
  if (fixBody) {
    body.style.overflow = 'hidden';
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.right = '0';
    body.style.left = '0';
    body.style.width = '100%';
  } else {
    // The global overflow-x:hidden otherwise turns the body into a new scroll
    // container when root overflow is locked, displacing sticky headers by the
    // document's scroll offset. Keep the document as their containing scroller.
    body.style.overflow = 'visible';
  }
  if (scrollbarWidth > 0) body.style.paddingRight = `${scrollbarWidth}px`;
  root.style.overflow = 'hidden';
  root.style.overscrollBehavior = 'none';

  syncVisualViewportCssVariables();
  const viewport = window.visualViewport;
  viewport?.addEventListener('resize', syncVisualViewportCssVariables);
  viewport?.addEventListener('scroll', syncVisualViewportCssVariables);
  removeViewportListeners = () => {
    viewport?.removeEventListener('resize', syncVisualViewportCssVariables);
    viewport?.removeEventListener('scroll', syncVisualViewportCssVariables);
  };
  document.addEventListener('touchmove', preventBackgroundTouchMove, { passive: false });
}

export function unlockDocumentScroll({ restoreOnlyIfMoved = false }: { restoreOnlyIfMoved?: boolean } = {}) {
  recordScrollDiagnostic('DOCUMENT_UNLOCK', { depth: modalLockDepth, snapshotScroll: scrollLockSnapshot?.scrollY });
  modalLockDepth = Math.max(0, modalLockDepth - 1);
  if (modalLockDepth > 0 || !scrollLockSnapshot) return;

  const snapshot = scrollLockSnapshot;
  const generation = scrollLockGeneration;
  const intent = scrollIntentVersion;
  const page = window.location.href;
  const entry = window.history.state?.key;
  scrollLockSnapshot = null;
  removeViewportListeners?.();
  removeViewportListeners = null;
  document.removeEventListener('touchmove', preventBackgroundTouchMove);

  const body = document.body;
  const root = document.documentElement;
  body.style.overflow = snapshot.body.overflow ?? '';
  body.style.position = snapshot.body.position ?? '';
  body.style.top = snapshot.body.top ?? '';
  body.style.right = snapshot.body.right ?? '';
  body.style.left = snapshot.body.left ?? '';
  body.style.width = snapshot.body.width ?? '';
  body.style.paddingRight = snapshot.body.paddingRight ?? '';
  root.style.overflow = snapshot.rootOverflow;
  root.style.overscrollBehavior = snapshot.rootOverscrollBehavior;
  if (snapshot.viewportHeight) root.style.setProperty('--visual-viewport-height', snapshot.viewportHeight);
  else root.style.removeProperty('--visual-viewport-height');
  if (snapshot.viewportOffsetTop) root.style.setProperty('--visual-viewport-offset-top', snapshot.viewportOffsetTop);
  else root.style.removeProperty('--visual-viewport-offset-top');
  // The visual viewport may have changed while the modal was open. Do not
  // leave the app with the stale pre-lock measurement after restoring styles.
  syncVisualViewportCssVariables();

  const restore = () => {
    // Safari's dialog/focus cleanup and the asynchronous modal history POP can
    // run after the first unlock. Give the saved page position the final say,
    // unless the member has since scrolled, navigated, or opened another layer.
    if (typeof window === 'undefined' || !root.isConnected
      || modalLockDepth || generation !== scrollLockGeneration || intent !== scrollIntentVersion
      || page !== window.location.href || entry !== window.history.state?.key) return;
    // A retained review background already has the right document position.
    // Avoid issuing a redundant scroll command during its pre-paint handoff.
    if (restoreOnlyIfMoved && window.scrollY === snapshot.scrollY) return;
    const previousScrollBehavior = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    window.scrollTo({ top: snapshot.scrollY, left: 0, behavior: 'auto' });
    root.style.scrollBehavior = previousScrollBehavior;
  };
  restore();
  return restore;
}

function restoreAfterDialogCleanup(restore?: () => void) {
  if (restore && typeof window !== 'undefined') {
    const viewportWindow = window;
    viewportWindow.requestAnimationFrame(() => viewportWindow.requestAnimationFrame(restore));
  }
}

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
      default: "border border-primary/90 bg-primary text-primary-foreground shadow-none hover:bg-primary/90",
      destructive: "border border-red-400/25 bg-red-500 text-white shadow-none hover:bg-red-500/90",
      outline: "border border-border/90 bg-surface text-foreground shadow-none hover:border-foreground/15 hover:bg-muted/70",
      secondary: "border border-transparent bg-muted/80 text-foreground shadow-none hover:bg-muted",
      ghost: "border border-transparent bg-transparent text-muted-foreground shadow-none hover:bg-muted/70 hover:text-foreground",
      link: "text-primary underline-offset-4 hover:underline",
      primary: "border border-primary/90 bg-primary text-primary-foreground shadow-none hover:bg-primary/90",
    };
    const sizes = {
      default: "h-11 px-4 py-2",
      sm: "h-9 rounded-[10px] px-3.5",
      lg: "h-12 rounded-[10px] px-7",
      icon: "h-11 w-11 rounded-[10px]",
    };
    return (
      <button
        className={cn(
          "pressable inline-flex items-center justify-center whitespace-nowrap rounded-[10px] text-sm font-semibold tracking-[-0.01em] ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50",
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

// --- SEGMENTED CONTROL ---
export interface SegmentedControlOption<T extends string> {
  value: T;
  label: string;
}

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  className,
}: {
  value: T;
  options: ReadonlyArray<SegmentedControlOption<T>>;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div
      className={cn("inline-grid grid-flow-col rounded-xl border border-border/70 bg-muted/65 p-1", className)}
      role="group"
      aria-label={ariaLabel}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            type="button"
            key={option.value}
            onClick={() => onChange(option.value)}
            aria-pressed={selected}
            className={cn(
              "pressable min-h-9 rounded-lg px-3 text-xs font-semibold transition-[background-color,color,box-shadow] sm:px-4",
              selected
                ? "bg-surface-raised text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

// --- INPUT ---
export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-11 w-full rounded-[10px] border border-border bg-surface px-4 py-2 text-base text-foreground shadow-none ring-offset-background transition-[border-color,box-shadow,background-color] duration-150 file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground/70 focus-visible:border-primary/55 focus-visible:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25 disabled:cursor-not-allowed disabled:opacity-50",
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
          "flex min-h-[96px] w-full rounded-[10px] border border-border bg-surface px-4 py-3 text-base text-foreground shadow-none ring-offset-background transition-[border-color,box-shadow,background-color] duration-150 placeholder:text-muted-foreground/70 focus-visible:border-primary/55 focus-visible:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25 disabled:cursor-not-allowed disabled:opacity-50",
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
  backdropClassName?: string;
  /** Scoped snapshot while an internal composer screen is moving. */
  viewportStyle?: React.CSSProperties;
  /** A composer may push an inner screen on the same modal history layer. */
  collapseHistoryEntries?: boolean;
  fullScreen?: boolean;
  bottomSheet?: boolean;
  ariaLabel?: string;
  manageHistory?: boolean;
  closeDisabled?: boolean;
  /** Runs after this layer's history entry has been removed. */
  onAfterClose?: () => void;
}

export function Modal({
  isOpen: requestedOpen,
  onClose,
  children,
  className,
  backdropClassName,
  viewportStyle,
  collapseHistoryEntries = false,
  fullScreen,
  bottomSheet = false,
  ariaLabel = "Dialog",
  manageHistory = true,
  closeDisabled = false,
  onAfterClose,
}: ModalProps) {
  const routeVisible = useRouteVisible();
  const isOpen = requestedOpen && routeVisible;
  const reducedMotion = useReducedMotion();
  const dragControls = useDragControls();
  const [scrollLockReady, setScrollLockReady] = React.useState(false);
  const returnFocusRef = React.useRef<HTMLElement | null>(null);
  const finalScrollRestoreRef = React.useRef<(() => void) | undefined>(undefined);
  const layerRef = React.useRef(0);
  const wasOpenRef = React.useRef(false);
  const onCloseRef = React.useRef(onClose);
  const closeDisabledRef = React.useRef(closeDisabled);
  const onAfterCloseRef = React.useRef(onAfterClose);
  onCloseRef.current = onClose;
  closeDisabledRef.current = closeDisabled;
  onAfterCloseRef.current = onAfterClose;

  if (isOpen && !wasOpenRef.current) {
    modalSequence += 1;
    layerRef.current = modalSequence;
  }
  wasOpenRef.current = isOpen;

  React.useLayoutEffect(() => {
    if (!isOpen) return;
    const layer = layerRef.current;
    const previousHistoryState = window.history.state;
    const supportsHistory = manageHistory && typeof window.history?.pushState === 'function';
    let ownsHistoryEntry = false;

    if (supportsHistory) {
      window.history.pushState({ ...previousHistoryState, __filmeeModalLayer: layer }, document.title);
      modalHistoryStack.push(layer);
      ownsHistoryEntry = true;
    }

    const handlePopState = (event: PopStateEvent) => {
      if (currentPopIsProgrammatic) return;
      const isTopLayer = modalHistoryStack[modalHistoryStack.length - 1] === layer;
      const remainsOnOwnEntry = event.state?.__filmeeModalLayer === layer;
      if (!isTopLayer || remainsOnOwnEntry) return;

      if (closeDisabledRef.current) {
        window.history.pushState({ ...event.state, __filmeeModalLayer: layer }, document.title);
        ownsHistoryEntry = true;
        return;
      }

      ownsHistoryEntry = false;
      modalHistoryStack.pop();
      onCloseRef.current();
    };

    window.addEventListener('popstate', handlePopState);
    returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    lockDocumentScroll();
    // Acquire our shared route/dialog lock before Headless Dialog mounts. Its
    // child layout effects otherwise lock the root first, and our snapshot can
    // capture that temporary overflow or overlap its iOS touch suppression.
    setScrollLockReady(true);

    return () => {
      setScrollLockReady(false);
      window.removeEventListener('popstate', handlePopState);
      const stackIndex = modalHistoryStack.lastIndexOf(layer);
      if (stackIndex >= 0) modalHistoryStack.splice(stackIndex, 1);
      const restore = unlockDocumentScroll();
      finalScrollRestoreRef.current = restore;
      const afterClose = onAfterCloseRef.current;
      if (ownsHistoryEntry && window.history.state?.__filmeeModalLayer === layer) {
        // Internal close buttons do not know about the sentinel entry. Remove it
        // without adding another route so Android Back still targets app history.
        const finishHistoryRemoval = () => {
          if (collapseHistoryEntries && window.history.state?.__filmeeModalLayer === layer) {
            removeModalHistoryEntry(finishHistoryRemoval);
            return;
          }
          restore?.();
          afterClose?.();
        };
        removeModalHistoryEntry(finishHistoryRemoval);
      } else {
        afterClose?.();
      }
      // A feed card unmounts its share sheet immediately, so it has no exit
      // animation callback. Wait through layout/passive cleanup and focus.
      restoreAfterDialogCleanup(restore);
      const returnFocusTarget = returnFocusRef.current;
      window.requestAnimationFrame(() => {
        if (returnFocusTarget?.isConnected) returnFocusTarget.focus({ preventScroll: true });
      });
    };
  }, [isOpen, manageHistory, collapseHistoryEntries]);

  const modalZIndex = 910 + layerRef.current * 2;

  return (
    <AnimatePresence onExitComplete={() => restoreAfterDialogCleanup(finalScrollRestoreRef.current)}>
      {isOpen && scrollLockReady && (
        <HeadlessDialog
          static
          open={isOpen}
          onClose={() => {
            if (!closeDisabledRef.current) onCloseRef.current();
          }}
          aria-label={ariaLabel}
          className="relative"
          style={{ zIndex: modalZIndex }}
          data-modal-layer={layerRef.current}
        >
          <motion.div
            initial={fullScreen || (bottomSheet && reducedMotion) ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={bottomSheet ? { duration: reducedMotion ? 0 : 0.18 } : undefined}
            className={cn("modal-viewport bg-[#05060a]/72 backdrop-blur-md", backdropClassName)}
            style={{ ...viewportStyle, zIndex: modalZIndex }}
            aria-hidden="true"
          />
          <div
            className={cn("modal-viewport pointer-events-none flex justify-center", bottomSheet ? "items-end p-0" : "items-center", !bottomSheet && (fullScreen ? "p-0" : "p-4"))}
            style={{ ...viewportStyle, zIndex: modalZIndex + 1 }}
          >
            <HeadlessDialog.Panel
              className={cn("pointer-events-auto relative w-full", className, fullScreen && "h-full")}
              data-fullscreen={fullScreen ? 'true' : 'false'}
            >
              <motion.div
                drag={fullScreen && !closeDisabled ? 'x' : false}
                dragListener={false}
                dragControls={dragControls}
                dragConstraints={{ left: 0, right: typeof window === 'undefined' ? 0 : window.innerWidth }}
                dragElastic={0}
                dragSnapToOrigin
                onDragEnd={(_, info) => {
                  if (!closeDisabledRef.current && (info.offset.x > window.innerWidth * 0.35 || info.offset.x > 35 && info.velocity.x > 500)) onCloseRef.current();
                }}
                initial={bottomSheet ? { y: reducedMotion ? 0 : '100%' } : fullScreen ? { x: reducedMotion ? 0 : '100%' } : { opacity: 0, scale: 0.96, y: 20 }}
                animate={bottomSheet ? { y: 0 } : fullScreen ? { x: 0 } : { opacity: 1, scale: 1, y: 0 }}
                exit={bottomSheet ? { y: reducedMotion ? 0 : '100%' } : fullScreen ? { x: reducedMotion ? 0 : '100%' } : { opacity: 0, scale: 0.96, y: 20 }}
                transition={bottomSheet ? { duration: reducedMotion ? 0 : 0.22, ease: [0.32, 0.72, 0, 1] } : fullScreen ? { duration: reducedMotion ? 0 : 0.25, ease: [0.32, 0.72, 0, 1] } : { type: "spring", stiffness: 360, damping: 32 }}
                className="h-full w-full"
              >
                {children}
                {fullScreen && !closeDisabled && <div className="absolute inset-y-0 left-0 z-30 w-[22px] touch-none" aria-hidden="true" data-dialog-back-edge onPointerDown={event => dragControls.start(event)} />}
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
    <Card
      data-modal-content
      data-modal-scroll
      className={cn("flex max-h-[min(90dvh,var(--visual-viewport-height))] flex-col overflow-hidden border border-white/10 shadow-[0_28px_100px_rgba(0,0,0,0.45)]", className)}
    >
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
