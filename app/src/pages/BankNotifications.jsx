import { Link, useParams } from 'react-router-dom';
import NayaPaySettings from '../components/common/NayaPaySettings';

export default function BankNotifications() {
  const { bankName } = useParams();
  return (
    <div className="recurring-page">
      <Link className="back-link" to={bankName ? '/profile/bank-notifications' : '/profile'}>
        ← {bankName ? 'BANK NOTIFICATIONS' : 'PROFILE'}
      </Link>
      <div className="page-title compact">
        <h1>{bankName || 'BANK NOTIFICATIONS'}</h1>
      </div>
      <NayaPaySettings />
    </div>
  );
}
