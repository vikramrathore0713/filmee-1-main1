import React, { useLayoutEffect } from "react";

interface AuthShellProps {
  children?: React.ReactNode;
  className?: string;
}

/**
 * Keeps every authentication route on the same dark browser canvas. Applying
 * the class to the document as well as the route prevents mobile keyboard and
 * overscroll movement from exposing the signed-in theme underneath.
 */
export function AuthShell({ children, className = "" }: AuthShellProps) {
  useLayoutEffect(() => {
    const documentElements = [document.documentElement, document.body];
    documentElements.forEach((element) => element.classList.add("auth-document-canvas"));

    return () => {
      documentElements.forEach((element) => element.classList.remove("auth-document-canvas"));
    };
  }, []);

  return <div className={`auth-shell dark ${className}`}>{children}</div>;
}
