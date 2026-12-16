import {
  ReportContextType,
  withReportContext,
} from 'toolkit/extension/features/toolkit-reports/common/components/report-context';
import { NetWorthForecastComponent } from './component';

function mapReportContextToProps(context: ReportContextType) {
  return {
    filters: context.filters,
    allReportableTransactions: context.allReportableTransactions,
    allScheduledTransactions: context.allScheduledTransactions,
  };
}

export const NetWorthForecast =
  withReportContext(mapReportContextToProps)(NetWorthForecastComponent);
