import { Link } from 'react-router-dom';
import RecurringSettings from '../components/common/RecurringSettings';

export default function Recurring() {
  return (
    <div className="recurring-page">
      <Link className="back-link" to="/profile">
        ← PROFILE
      </Link>
      <div className="page-title compact">
        <span className="kicker">A LITTLE LESS TO REMEMBER</span>
        <h1>RECURRING MONEY</h1>
      </div>
      <RecurringSettings />
    </div>
  );
}
