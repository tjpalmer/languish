import Header from "./Header";
import LangList from "./LangList";
import Metric from "./Metric";
import Plot from "./Plot";
import { metricsAreExpanded } from "../state";

const App = () => (
  <div class="content">
    <Header />
    <div class={["display", { yOptionsExpanded: metricsAreExpanded() }]}>
      <Metric />
      <Plot />
      <LangList />
    </div>
  </div>
);

export default App;
