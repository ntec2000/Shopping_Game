/** ECharts에서 우리가 쓰는 것만. 그림은 canvas로 그린다(인라인 style을 막은 CSP에서도 된다) */
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import { AriaComponent, GridComponent, TooltipComponent } from 'echarts/components';
import { init as start, use } from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
use([BarChart, LineChart, PieChart, GridComponent, TooltipComponent, AriaComponent, CanvasRenderer]);
export const init = (el: HTMLElement) => start(el, null, { renderer: 'canvas' });
