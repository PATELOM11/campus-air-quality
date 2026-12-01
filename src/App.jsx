
import { useEffect, useState } from "react";
import mqtt from "mqtt";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import "./App.css";

// ---------- PROVISIONAL MQ BASELINES ----------
// Calculated from the initial readings supplied for each node.
// These are observed reference values, NOT verified clean-air values.

const BASELINES = {
  general: {
    mq2: 1008,
    mq135: 2446,
    mq7: 1759,
  },
  cafeteria: {
    mq2: 230,
    mq135: 1480,
    mq7: 628,
  },
};

// ---------- INITIAL NODE DATA ----------

const createInitialNode = () => ({
  mq135: { adc: null },
  mq2: { adc: null },
  mq7: { adc: null },
  bme280: {
    temperature: null,
    humidity: null,
    pressure: null,
  },
  ccs811: {
    eco2: null,
    tvoc: null,
  },
  pms7003: {
    pm1: null,
    pm25: null,
    pm10: null,
  },
  lastUpdate: null,
  history: [],
});

// ---------- NUMBER HELPERS ----------

function getNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const number = Number(value);

  return Number.isFinite(number) ? number : null;
}

function getBaselineChange(adc, baseline) {
  if (
    adc === null ||
    adc === undefined ||
    baseline === null ||
    baseline === undefined ||
    baseline === 0
  ) {
    return null;
  }

  return ((adc - baseline) / baseline) * 100;
}

// ---------- MQTT PAYLOAD HELPERS ----------

function readSensorValue(data, sensorNames, fieldNames) {
  for (const sensorName of sensorNames) {
    const sensor = data[sensorName];

    if (sensor && typeof sensor === "object") {
      for (const field of fieldNames) {
        const value = getNumber(sensor[field]);

        if (value !== null) return value;
      }
    }
  }

  for (const field of fieldNames) {
    const value = getNumber(data[field]);

    if (value !== null) return value;
  }

  return null;
}

function normalizePayload(payload) {
  const data =
    payload.data && typeof payload.data === "object"
      ? payload.data
      : payload;

  return {
    mq135: {
      adc: readSensorValue(data, ["mq135", "MQ135"], [
        "adc",
        "raw",
        "rawAdc",
        "raw_adc",
        "mq135_adc",
      ]),
    },

    mq2: {
      adc: readSensorValue(data, ["mq2", "MQ2"], [
        "adc",
        "raw",
        "rawAdc",
        "raw_adc",
        "mq2_adc",
      ]),
    },

    mq7: {
      adc: readSensorValue(data, ["mq7", "MQ7"], [
        "adc",
        "raw",
        "rawAdc",
        "raw_adc",
        "mq7_adc",
      ]),
    },

    bme280: {
      temperature: readSensorValue(data, ["bme280", "BME280"], [
        "temperature",
        "temp",
        "temperature_c",
      ]),

      humidity: readSensorValue(data, ["bme280", "BME280"], [
        "humidity",
        "humidity_percent",
      ]),

      pressure: readSensorValue(data, ["bme280", "BME280"], [
        "pressure",
        "pressure_hpa",
      ]),
    },

    ccs811: {
      eco2: readSensorValue(data, ["ccs811", "CCS811"], [
        "eco2",
        "eCO2",
        "co2",
        "equivalent_co2",
      ]),

      tvoc: readSensorValue(data, ["ccs811", "CCS811"], [
        "tvoc",
        "TVOC",
      ]),
    },

    pms7003: {
      pm1: readSensorValue(data, ["pms7003", "PMS7003"], [
        "pm1",
        "pm1_0",
        "pm1_0_ugm3",
      ]),

      pm25: readSensorValue(data, ["pms7003", "PMS7003"], [
        "pm25",
        "pm2_5",
        "pm2_5_ugm3",
      ]),

      pm10: readSensorValue(data, ["pms7003", "PMS7003"], [
        "pm10",
        "pm10_ugm3",
      ]),
    },
  };
}

// ---------- FORMATTING ----------

function formatValue(value, decimals = 1) {
  return value === null
    ? "--"
    : Number(value).toFixed(decimals);
}

function formatTime(date) {
  return date
    ? date.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "Waiting for data";
}

// ---------- REUSABLE COMPONENTS ----------

function SensorCard({
  title,
  subtitle,
  className = "",
  children,
}) {
  return (
    <article className={`card ${className}`}>
      <div className="card-heading">
        <span className="card-label">{title}</span>

        {subtitle && (
          <span className="card-subtitle">
            {subtitle}
          </span>
        )}
      </div>

      {children}
    </article>
  );
}

function Metric({
  label,
  value,
  unit,
  className = "",
}) {
  return (
    <div className={`metric ${className}`}>
      <span className="metric-label">{label}</span>

      <div className="metric-reading">
        <strong>{value}</strong>
        <small>{unit}</small>
      </div>
    </div>
  );
}

// ---------- MQ SENSOR INFORMATION ----------

const GAS_RESPONSES = {
  mq135: {
    title: "Air contaminants & vapours",
    gases: [
      "Ammonia",
      "Benzene vapour",
      "Alcohol vapour",
      "Smoke",
      "Hydrogen",
      "Sulphide compounds",
    ],
  },

  mq2: {
    title: "Combustible gases & smoke",
    gases: [
      "LPG",
      "Propane",
      "Methane",
      "Hydrogen",
      "Smoke",
    ],
  },

  mq7: {
    title: "Target gas",
    gases: ["Carbon monoxide (CO)"],
  },
};

// ---------- MQ SENSOR CARD ----------

function GasResponseCard({
  sensorName,
  adc,
  sensorKey,
  baseline,
}) {
  const response = GAS_RESPONSES[sensorKey];

  const change = getBaselineChange(adc, baseline);

  const changeText =
    change === null
      ? "--"
      : `${change > 0 ? "+" : ""}${change.toFixed(1)}`;

  return (
    <SensorCard
      title={sensorName}
      subtitle={response.title}
      className="gas-card"
    >
      <div className="gas-reading">
        <strong>{adc === null ? "--" : adc}</strong>
        <span>RAW ADC</span>
      </div>

      <div className="gas-list-heading">
        Gases this sensor can respond to
      </div>

      <div className="gas-tags">
        {response.gases.map((gas) => (
          <span className="gas-tag" key={gas}>
            <span className="gas-tag-dot" />
            {gas}
          </span>
        ))}
      </div>

      <div className="calibration-label">
        <span className="status-dot status-dot-neutral" />
        {adc === null
          ? "WAITING FOR SENSOR DATA"
          : "PROVISIONAL BASELINE ACTIVE"}
      </div>

      <div className="metric-grid">
        <Metric
          label="REFERENCE ADC"
          value={baseline}
          unit="ADC"
        />

        <Metric
          label="CHANGE FROM REFERENCE"
          value={changeText}
          unit="%"
        />
      </div>

      <p className="gas-note">
        Live sensor response compared with the initial
        observed reference. This is not a calibrated gas
        concentration or official air-quality classification.
      </p>
    </SensorCard>
  );
}

// ---------- US AQI CATEGORY ----------

function getUsAqiCategory(value) {
  if (value === null || value === undefined) return "--";

  if (value <= 50) return "Good";
  if (value <= 100) return "Moderate";
  if (value <= 150) return "Unhealthy for Sensitive Groups";
  if (value <= 200) return "Unhealthy";
  if (value <= 300) return "Very Unhealthy";

  return "Hazardous";
}

// ---------- NODE SECTION ----------

function NodeSection({
  title,
  description,
  node,
  nodeKey,
  now,
  includePMS = false,
  externalAir,
  airApiError,
}) {
  const hasData = node.lastUpdate !== null;

  const baseline = BASELINES[nodeKey];

  const isFresh =
    hasData && now - node.lastUpdate.getTime() < 30000;

  return (
    <section className="node-section">

      <div className="location-bar">
        <div>
          <span className="label">
            MONITORING LOCATION
          </span>

          <h2>{title}</h2>

          <p>{description}</p>
        </div>

        <div className={`updated ${isFresh ? "is-fresh" : ""}`}>
          <strong>
            {isFresh ? "DATA RECEIVING" : "WAITING / STALE"}
          </strong>

          <small>{formatTime(node.lastUpdate)}</small>
        </div>
      </div>

      <div className="cards">

        <GasResponseCard
          sensorName="Ammonia, benzene & air-contaminant response"
          sensorKey="mq135"
          adc={node.mq135.adc}
          baseline={baseline.mq135}
        />

        <GasResponseCard
          sensorName="Smoke & combustible-gas response"
          sensorKey="mq2"
          adc={node.mq2.adc}
          baseline={baseline.mq2}
        />

        <GasResponseCard
          sensorName="Carbon monoxide response"
          sensorKey="mq7"
          adc={node.mq7.adc}
          baseline={baseline.mq7}
        />

        <SensorCard
          title="ENVIRONMENTAL CONDITIONS"
          subtitle="Temperature · humidity · atmospheric pressure"
          className="environment-card"
        >
          <div className="metric-grid">

            <Metric
              label="TEMPERATURE"
              value={formatValue(node.bme280.temperature)}
              unit="°C"
            />

            <Metric
              label="HUMIDITY"
              value={formatValue(node.bme280.humidity)}
              unit="%"
            />

            <Metric
              label="PRESSURE"
              value={formatValue(node.bme280.pressure)}
              unit="hPa"
            />

          </div>
        </SensorCard>

        <SensorCard
          title="INDOOR AIR INDICATORS"
          subtitle="Equivalent CO₂ & total volatile organic compounds"
          className="environment-card"
        >
          <div className="metric-grid">

            <Metric
              label="eCO₂"
              value={formatValue(node.ccs811.eco2, 0)}
              unit="ppm"
            />

            <Metric
              label="TVOC"
              value={formatValue(node.ccs811.tvoc, 0)}
              unit="ppb"
            />

          </div>

          <p className="metric-note">
            eCO₂ is an equivalent estimate from the sensor,
            not a direct measurement of atmospheric CO₂.
          </p>
        </SensorCard>

        {includePMS && (
          <SensorCard
            title="PARTICULATE MATTER"
            subtitle="Airborne particle concentrations"
            className="environment-card particulate-card"
          >
            <div className="metric-grid">

              <Metric
                label="PM2.5"
                value={formatValue(externalAir.pm25)}
                unit="µg/m³"
              />

              <Metric
                label="PM10"
                value={formatValue(externalAir.pm10)}
                unit="µg/m³"
              />

            </div>

            <p className="metric-note">
              External air-quality data · Hourly updates
              {airApiError
                ? ` API unavailable: ${airApiError}`
                : ""}
            </p>
          </SensorCard>
        )}

      </div>

      <div className="section-grid">

        <div className="panel large">

          <div className="panel-header">
            <div>
              <h3>Air-contaminant response history</h3>

              <p>
                Raw ADC readings received from the ammonia /
                air-quality response sensor
              </p>
            </div>
          </div>

          <div className="chart">

            {node.history.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={node.history}>

                  <CartesianGrid strokeDasharray="3 3" />

                  <XAxis dataKey="time" />

                  <YAxis />

                  <Tooltip />

                  <Line
                    type="monotone"
                    dataKey="adc"
                    stroke="#f5df42"
                    strokeWidth={3}
                    dot={false}
                    connectNulls={false}
                  />

                </LineChart>
              </ResponsiveContainer>
            ) : (
              <p className="empty-state">
                Waiting for sensor readings...
              </p>
            )}

          </div>
        </div>

        <div className="panel">

          <h3>Overall air quality assessment</h3>

          <p>
            Independent assessment for this location
          </p>

          <div className="assessment-status">
            {hasData
              ? "PROVISIONAL BASELINE COMPARISON ACTIVE"
              : "WAITING FOR SENSOR DATA"}
          </div>

          <p className="notice">
            Live MQ readings are compared with their
            initial observed references. This comparison
            does not represent a verified Good, Moderate
            or Poor air-quality rating.
          </p>

        </div>

      </div>

      {includePMS && (
        <section className="panel aqi-panel">

          <div className="panel-header">
            <div>
              <h3>Cafeteria Air Quality Index</h3>

              <p>
                US AQI · external model estimate
              </p>
            </div>
          </div>

          <div className="assessment-status">
            {externalAir.usAqi === null
              ? "API DATA UNAVAILABLE"
              : `${Math.round(externalAir.usAqi)} · ${getUsAqiCategory(externalAir.usAqi).toUpperCase()}`}
          </div>

          <p className="notice">
            {externalAir.time
              ? `Model timestamp: ${externalAir.time}. `
              : ""}
            US AQI
            {airApiError
              ? ` API error: ${airApiError}`
              : ""}
          </p>

        </section>
      )}

    </section>
  );
}

// ---------- MAIN APP ----------

function App() {
  const [nodes, setNodes] = useState({
    general: createInitialNode(),
    cafeteria: createInitialNode(),
  });

  const [brokerConnected, setBrokerConnected] = useState(false);

  const [mqttError, setMqttError] = useState("");

  const [now, setNow] = useState(Date.now());

  const [externalAir, setExternalAir] = useState({
    pm25: null,
    pm10: null,
    usAqi: null,
    time: null,
  });

  const [airApiError, setAirApiError] = useState("");

  // ---------- CLOCK ----------

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 5000);

    return () => clearInterval(timer);
  }, []);

  // ---------- OPEN-METEO AIR QUALITY API ----------

  useEffect(() => {
    const url =
      "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=23.1884&longitude=72.6282&current=pm10,pm2_5,us_aqi&timezone=Asia%2FKolkata";

    let active = true;

    const fetchExternalAir = async () => {
      try {
        const response = await fetch(url);

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const result = await response.json();

        const current = result.current;

        if (!current) {
          throw new Error("Current air-quality data missing");
        }

        if (active) {
          setExternalAir({
            pm25: getNumber(current.pm2_5),
            pm10: getNumber(current.pm10),
            usAqi: getNumber(current.us_aqi),
            time: current.time || null,
          });

          setAirApiError("");
        }

      } catch (error) {
        console.error(
          "External air-quality API error:",
          error
        );

        if (active) {
          setAirApiError(
            error.message || "Request failed"
          );
        }
      }
    };

    fetchExternalAir();

    const apiTimer = setInterval(
      fetchExternalAir,
      60 * 60 * 1000
    );

    return () => {
      active = false;
      clearInterval(apiTimer);
    };
  }, []);

  // ---------- MQTT CONNECTION ----------

  useEffect(() => {
    const host = import.meta.env.VITE_MQTT_HOST;
    const port = import.meta.env.VITE_MQTT_WS_PORT;
    const username = import.meta.env.VITE_MQTT_USERNAME;
    const password = import.meta.env.VITE_MQTT_PASSWORD;
    const topic = import.meta.env.VITE_MQTT_TOPIC;

    if (!host || !port || !username || !password || !topic) {
      setMqttError(
        "MQTT environment configuration is incomplete."
      );

      return undefined;
    }

    const client = mqtt.connect(
      `wss://${host}:${port}/mqtt`,
      {
        username,
        password,
        protocol: "wss",
        reconnectPeriod: 3000,
        connectTimeout: 10000,
        clean: true,
      }
    );

    client.on("connect", () => {
      console.log("MQTT broker connected");

      setBrokerConnected(true);
      setMqttError("");

      client.subscribe(topic, (error) => {
        if (error) {
          console.error(
            "MQTT subscription error:",
            error
          );

          setMqttError(
            "Could not subscribe to MQTT topic."
          );
        } else {
          console.log("Subscribed to:", topic);
        }
      });
    });

    client.on("message", (receivedTopic, payload) => {
      try {
        const data = JSON.parse(payload.toString());

        const topicParts = receivedTopic
          .toLowerCase()
          .split("/");

        let nodeName = null;

        if (topicParts.includes("general")) {
          nodeName = "general";
        } else if (topicParts.includes("cafeteria")) {
          nodeName = "cafeteria";
        } else if (
          data.node === "general" ||
          data.node === "cafeteria"
        ) {
          nodeName = data.node;
        }

        if (!nodeName) {
          console.warn(
            "Ignoring message with unknown node:",
            receivedTopic
          );

          return;
        }

        const readings = normalizePayload(data);

        const receivedAt = new Date();

        setNodes((previous) => {
          const oldNode = previous[nodeName];

          const newHistory = [
            ...oldNode.history,
            {
              time: formatTime(receivedAt),
              adc: readings.mq135.adc,
            },
          ].slice(-20);

          return {
            ...previous,

            [nodeName]: {
              ...oldNode,
              ...readings,
              lastUpdate: receivedAt,
              history: newHistory,
            },
          };
        });

      } catch (error) {
        console.error(
          "Invalid MQTT JSON payload:",
          error
        );
      }
    });

    client.on("error", (error) => {
      console.error("MQTT connection error:", error);

      setBrokerConnected(false);

      setMqttError(
        "MQTT connection error. Retrying..."
      );
    });

    client.on("close", () => {
      setBrokerConnected(false);

      console.log("MQTT connection closed");
    });

    client.on("reconnect", () => {
      setBrokerConnected(false);

      console.log("Reconnecting to MQTT broker...");
    });

    return () => {
      client.end(true);
    };
  }, []);

  // ---------- RENDER ----------

  return (
    <div className="app">

      <header className="header">

        <div>
          <p className="eyebrow">
            SMART CAMPUS · ENVIRONMENTAL INTELLIGENCE
          </p>

          <h1>Campus Air Intelligence Hub</h1>

          <p className="subtitle">
            Real-time air quality monitoring across campus locations
          </p>
        </div>

        <div className="connection">

          <span
            className="online-dot"
            style={{
              opacity: brokerConnected ? 1 : 0.35,
            }}
          />

          <div>
            <strong>
              {brokerConnected
                ? "MQTT BROKER CONNECTED"
                : "MQTT DISCONNECTED"}
            </strong>

            <small>
              {brokerConnected
                ? "Waiting for node sensor messages"
                : "Connecting to HiveMQ..."}
            </small>
          </div>

        </div>

      </header>

      <main className="container">

        {mqttError && (
          <div className="notice">
            {mqttError}
          </div>
        )}

        <NodeSection
          title="Scenario 1 · General Campus"
          description="General monitoring node · Five sensors"
          node={nodes.general}
          nodeKey="general"
          now={now}
        />

        <NodeSection
          title="Scenario 2 · Cafeteria"
          description="Cafeteria monitoring node · Five physical sensors and external particulate data"
          node={nodes.cafeteria}
          nodeKey="cafeteria"
          now={now}
          includePMS
          externalAir={externalAir}
          airApiError={airApiError}
        />

        <section className="panel system-panel">

          <h3>System information</h3>

          <div className="system-row">
            <span>MQTT Broker</span>

            <strong>
              {brokerConnected
                ? "CONNECTED"
                : "DISCONNECTED"}
            </strong>
          </div>

          <div className="system-row">
            <span>General Node</span>

            <strong>
              {nodes.general.lastUpdate
                ? "DATA RECEIVED"
                : "WAITING FOR DATA"}
            </strong>
          </div>

          <div className="system-row">
            <span>Cafeteria Node</span>

            <strong>
              {nodes.cafeteria.lastUpdate
                ? "DATA RECEIVED"
                : "WAITING FOR DATA"}
            </strong>
          </div>

          <div className="system-row">
            <span>Data source</span>

            <strong>HiveMQ MQTT</strong>
          </div>

        </section>

      </main>

      <footer>
        Campus Air Intelligence Hub · ESP32 · MQTT · Environmental Monitoring
      </footer>

    </div>
  );
}

export default App;
