import {
  ReportContextType,
  withReportContext,
} from 'toolkit/extension/features/toolkit-reports/common/components/report-context';
import { TargetsComponent } from './component';

const NO_FILTERED_CATEGORIES = new Set<string>();

function mapReportContextToProps(context: ReportContextType) {
  return {
    categoryFilterIds: context.filters?.categoryFilterIds ?? NO_FILTERED_CATEGORIES,
  };
}

export const Targets = withReportContext(mapReportContextToProps)(TargetsComponent);
