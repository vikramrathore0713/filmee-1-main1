import React, { useLayoutEffect } from "react";

interface AuthShellProps {
  children?: React.ReactNode;
  className?: string;
  layout?: "default" | "login";
}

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
    documentElements.forEach((element) => element.classList.add(...documentClasses));

    return () => {
      documentElements.forEach((element) => element.classList.remove(...documentClasses));
    };
  }, [layout]);

  const layoutClass = layout === "login" ? "auth-shell--login" : "";
  return <div className={`auth-shell ${layoutClass} dark ${className}`}>{children}</div>;
}
