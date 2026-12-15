import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminRoute, ProtectedRoute } from './Routes';

const auth = vi.hoisted(() => ({ value: {} as any }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth.value }));

const tree = (el: JSX.Element, path = '/secret') => render(
  <MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/login" element={<p>login page</p>} />
    <Route path="/onboarding" element={<p>onboarding page</p>} />
    <Route element={el}><Route path="/secret" element={<p>secret content</p>} /></Route>
  </Routes></MemoryRouter>);

describe('route guards', () => {
  beforeEach(() => { auth.value = { session: null, loading: false, profile: undefined, profileLoading: false }; });

  it('redirects signed-out users to login', () => {
    tree(<ProtectedRoute />);
    expect(screen.getByText('login page')).toBeInTheDocument();
    expect(screen.queryByText('secret content')).toBeNull();
  });
  it('sends signed-in users who have not onboarded to onboarding', () => {
    auth.value = { session: {}, loading: false, profile: { onboarded: false }, profileLoading: false };
    tree(<ProtectedRoute />);
    expect(screen.getByText('onboarding page')).toBeInTheDocument();
  });
  it('lets onboarded users through', () => {
    auth.value = { session: {}, loading: false, profile: { onboarded: true }, profileLoading: false };
    tree(<ProtectedRoute />);
    expect(screen.getByText('secret content')).toBeInTheDocument();
  });
  it('blocks non-admins from admin routes', () => {
    auth.value = { session: {}, loading: false, profile: { onboarded: true, is_admin: false }, profileLoading: false };
    tree(<AdminRoute />);
    expect(screen.queryByText('secret content')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent(/administrator access/i);
  });
  it('allows admins', () => {
    auth.value = { session: {}, loading: false, profile: { onboarded: true, is_admin: true }, profileLoading: false };
    tree(<AdminRoute />);
    expect(screen.getByText('secret content')).toBeInTheDocument();
  });
});
