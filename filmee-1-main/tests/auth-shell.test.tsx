import React from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AuthShell } from '../components/AuthShell';

describe('AuthShell document layout', () => {
  it('applies the shared auth canvas contract to default auth routes', () => {
    const view = render(<AuthShell>Create account</AuthShell>);

    expect(document.documentElement).toHaveClass('auth-document-canvas');
    expect(document.body).toHaveClass('auth-document-canvas');
    expect(document.body).not.toHaveClass('auth-login-document');
    expect(view.container.firstElementChild).toHaveClass('auth-shell');
    expect(view.container.firstElementChild).not.toHaveClass('auth-shell--login');

    view.unmount();

    expect(document.documentElement).not.toHaveClass('auth-document-canvas');
    expect(document.body).not.toHaveClass('auth-document-canvas');
  });

  it('scopes the compact login variant to Login and cleans it up', () => {
    const view = render(<AuthShell layout="login">Sign in</AuthShell>);

    expect(document.documentElement).toHaveClass('auth-document-canvas', 'auth-login-document');
    expect(document.body).toHaveClass('auth-document-canvas', 'auth-login-document');
    expect(view.container.firstElementChild).toHaveClass('auth-shell--login');

    view.unmount();

    expect(document.documentElement).not.toHaveClass('auth-document-canvas');
    expect(document.body).not.toHaveClass('auth-document-canvas');
    expect(document.documentElement).not.toHaveClass('auth-login-document');
    expect(document.body).not.toHaveClass('auth-login-document');
  });
});
