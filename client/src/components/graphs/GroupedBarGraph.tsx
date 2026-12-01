import Chart from "react-apexcharts";
import type { ApexOptions } from "apexcharts";

type GroupedBarGraphProps = {
  options: ApexOptions;
  series: Array<{ name: string; data: number[] }>;
};

const GroupedBarGraph = ({ options, series }: GroupedBarGraphProps) => (
  <Chart options={options} series={series} type="bar" height={400} />
);

export default GroupedBarGraph;
