import React, { useLayoutEffect } from "react";

interface AuthShellProps {
  children?: React.ReactNode;
  className?: string;
  layout?: "default" | "login";
}
const documentClassUsers = new Map<string, number>();

/**
 * Keeps every authentication route on the same dark browser canvas. Applying
 * the class to the document as well as the route prevents mobile keyboard and
 * overscroll movement from exposing the signed-in theme underneath.
 */
export function AuthShell({ children, className = "", layout = "default" }: AuthShellProps) {
  useLayoutEffect(() => {
    const documentElements = [document.documentElement, document.body];
    const documentClasses = [
      "auth-document-canvas",
      ...(layout === "login" ? ["auth-login-document"] : []),
    ];
    documentClasses.forEach(name => {
      documentClassUsers.set(name, (documentClassUsers.get(name) ?? 0) + 1);
      documentElements.forEach(element => element.classList.add(name));
    });

    return () => {
      documentClasses.forEach(name => {
        const remaining = (documentClassUsers.get(name) ?? 1) - 1;
        if (remaining > 0) documentClassUsers.set(name, remaining);
        else {
          documentClassUsers.delete(name);
          documentElements.forEach(element => element.classList.remove(name));
        }
      });
    };
  }, [layout]);

  const layoutClass = layout === "login" ? "auth-shell--login" : "";
  return (
    <div
      className={`auth-shell ${layoutClass} dark relative isolate overflow-x-hidden bg-[#0b0a0f] text-[#f4efe5] selection:bg-[#b8a4ff]/30 selection:text-white ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(circle_at_18%_-8%,rgba(184,164,255,0.12),transparent_34%),linear-gradient(180deg,#0b0a0f_0%,#0d0c12_100%)]"
      />
      {children}
    </div>
  );
}
