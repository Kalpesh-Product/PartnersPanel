import Chart from "react-apexcharts";
import type { ApexOptions } from "apexcharts";

type DonutChartProps = {
  centerLabel: string;
  labels: string[];
  colors: string[];
  series: number[];
  tooltipValue: string[];
};

const DonutChart = ({ centerLabel, labels, colors, series, tooltipValue }: DonutChartProps) => {
  const options: ApexOptions = {
    chart: { type: "donut", fontFamily: "Poppins-SemiBold", toolbar: { show: false } },
    labels,
    colors,
    legend: { position: "bottom", fontFamily: "Poppins-SemiBold", fontSize: "11px", itemMargin: { horizontal: 8, vertical: 3 } },
    dataLabels: { enabled: true, formatter: (value) => `${Number(value).toFixed(0)}%` },
    tooltip: { y: { formatter: (_value, context) => tooltipValue[context.seriesIndex] || "0 tickets" } },
    plotOptions: {
      pie: {
        donut: {
          size: "65%",
          labels: {
            show: true,
            value: { show: true, fontFamily: "Poppins-SemiBold", fontSize: "14px", fontWeight: 600 },
            total: {
              show: true,
              label: `Total ${centerLabel}`,
              fontFamily: "Poppins-SemiBold",
              fontSize: "13px",
              fontWeight: 600,
              formatter: (context) => String(context.globals.seriesTotals.reduce((sum: number, value: number) => sum + value, 0)),
            },
          },
        },
      },
    },
  };

  return <Chart options={options} series={series} type="donut" height={320} width="100%" />;
};

export default DonutChart;
