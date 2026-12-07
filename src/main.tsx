import { createRoot } from "react-dom/client";
import { Admin } from "./admin";
import { Entry } from "./entry";
import { Live } from "./live";
import "./style.css";
const parts = location.pathname.split("/").filter(Boolean), code = (parts[1] || "").toUpperCase();
function App() {

  if (parts[0] === "admin") return code ? <Live role="admin" code={code} /> : <Admin />;

  if (parts[0] === "tv") return code ? <Live role="tv" code={code} /> : <Entry tv />;

  return <Entry />;
}
createRoot(document.getElementById("root")!).render(<App />);
