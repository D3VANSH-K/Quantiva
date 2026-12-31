import LinkRow from '../../components/LinkRow';

const TABS = [
  { to: '/insights', text: 'Performance' },
  { to: '/insights/forecast', text: 'Forecast' },
  { to: '/insights/reports', text: 'Reports' },
];

const InsightTabs = () => <LinkRow label="Insights" items={TABS} />;
export default InsightTabs;
