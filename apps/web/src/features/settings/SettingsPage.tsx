import { useAuth } from '../../auth/AuthProvider';
import { Button, PageHeader } from '../../components/ui';

export default function SettingsPage() {
  const { user, logout } = useAuth();
  return (
    <>
      <PageHeader title="Settings" />
      <p className="mb-4 text-muted">Signed in as {user?.email}</p>
      <Button onClick={() => void logout()}>Log out</Button>
    </>
  );
}
