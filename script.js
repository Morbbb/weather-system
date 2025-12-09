const broker = "wss://broker.hivemq.com:8884/mqtt";
const clientId = "web_dashboard_" + Math.random().toString(16).substr(2, 8);
const topic = "test/esp32/topic";

const client = mqtt.connect(broker, {
    clientId,
    clean: true,
    reconnectPeriod: 1000,
    connectTimeout: 30000,
});

client.on("connect", () => {
    console.log("Connected to HiveMQ WebSocket");
    client.subscribe(topic);
});

function updateGauge(value, maxValue, bgId, fillId, textId, unit="", minValue=0){
    const bg = document.getElementById(bgId);
    const fill = document.getElementById(fillId);
    const totalLength = bg.getTotalLength();

    // Compute percent based on min/max
    let percent = (value - minValue) / (maxValue - minValue);
    percent = Math.min(Math.max(percent,0),1); // clamp 0-1

    fill.style.strokeDasharray = `${percent*totalLength} ${totalLength}`;
    fill.style.strokeDashoffset = 0;

    document.getElementById(textId).textContent = value + unit;
}


/* -----------------------------
   📈 Chart.js Setup
------------------------------ */
let tempData = [];
let humData = [];
let labels = [];

const tempChart = new Chart(document.getElementById("tempChart"), {
    type: "line",
    data: {
        labels,
        datasets: [{
            label: "Temperature (°C)",
            data: tempData,
            borderWidth: 2,
            tension: 0.3
        }]
    },
    options: { responsive: true }
});

const humChart = new Chart(document.getElementById("humChart"), {
    type: "line",
    data: {
        labels,
        datasets: [{
            label: "Humidity (%)",
            data: humData,
            borderWidth: 2,
            tension: 0.3
        }]
    },
    options: { responsive: true }
});

function addChartPoint(temp, hum) {
    const timestamp = new Date().toLocaleTimeString();

    labels.push(timestamp);
    tempData.push(temp);
    humData.push(hum);

    // Limit data to last 100 points
    if (labels.length > 100) {
        labels.shift();
        tempData.shift();
        humData.shift();
    }

    tempChart.update();
    humChart.update();
}

/* --------------------------------------------------
   MQTT MESSAGE HANDLER
--------------------------------------------------- */
client.on("message", (topic, message) => {
    try {
        const data = JSON.parse(message.toString());

        if (data.temperature !== undefined) 
            updateGauge(parseFloat(data.temperature), 50, "temp-bg", "temp-fill", "temp", " °C");

        if (data.humidity !== undefined) 
            updateGauge(parseFloat(data.humidity), 100, "hum-bg", "hum-fill", "hum", " %");

        if (data.pressure !== undefined) 
    updateGauge(parseFloat(data.pressure), 1050, "pres-bg", "pres-fill", "pressure", " hPa", 950);


        if (data.lux !== undefined){
            updateGauge(parseFloat(data.lux), 10000, "lux-bg", "lux-fill", "lux", " lx");
            const v = parseFloat(data.lux);
            const cat = v<=1?"Dark":v<=100?"Low":v<=300?"Medium":v<=1000?"Bright":v<=5000?"Very Bright":"Intense";
            document.getElementById("lux_category").innerText = cat;
        }

        if (data.rain_percent !== undefined){
            const v = parseFloat(data.rain_percent);
            updateGauge(v, 100, "rain-bg", "rain-fill", "rain_percent", " %");
            const cat = v<=0?"No Rain":v<=33?"Light":v<=66?"Moderate":"Heavy";
            document.getElementById("rain_category").innerText = cat;
        }

        if (data.wind_speed !== undefined) {
            // Convert from m/s to km/h
            const windKmh = (parseFloat(data.wind_speed) * 3.6).toFixed(1);
            updateGauge(windKmh, 108, "wind-bg", "wind-fill", "wind_speed", " km/h");
        }

        if (data.wind_angle !== undefined && data.wind_compass !== undefined){
            const angle = parseFloat(data.wind_angle);
            document.getElementById("wind_angle").innerText = angle.toFixed(0)+"°";
            document.getElementById("wind_compass").innerText = data.wind_compass;
            document.getElementById("compass-needle")
                .setAttribute("transform", `rotate(${angle},50,50)`);
        }

        /*     📈 ADD DATA TO GRAPHS     */
        if (data.temperature !== undefined && data.humidity !== undefined) {
            addChartPoint(parseFloat(data.temperature), parseFloat(data.humidity));
        }

        if(data.temperature !== undefined){
            tempBuffer.push(parseFloat(data.temperature)); // store for 10-min estimate
        }

        if(data.rain_percent !== undefined){
            updateWeatherStatus(parseFloat(data.rain_percent));
        }

    } catch(err){
        console.error("Invalid JSON:", err);
    }
});

/* ---------------- LED CONTROL ---------------- */
const ledTopic = "test/esp32/led";
const ledButton = document.getElementById("ledButton");
let ledState = false;

ledButton.addEventListener("click", ()=>{
    ledState = !ledState;
    client.publish(ledTopic, ledState ? "on" : "off");
    ledButton.classList.toggle("active", ledState);
    ledButton.innerText = ledState ? "LED ON" : "LED OFF";
});

/* ----------------- TOP SUMMARY UPDATES ----------------- */
// Store last 10 min temperatures
let tempBuffer = [];
let tempEstimate = 0;

// Update every 1 minute
setInterval(() => {
    if(tempBuffer.length > 0){
        const sum = tempBuffer.reduce((a,b)=>a+b,0);
        tempEstimate = (sum / tempBuffer.length).toFixed(1);
        document.getElementById("temp_estimate").innerText = tempEstimate + " °C"; // summary bar
        tempBuffer = []; // reset for next 1 min
    }
}, 1*60*1000); // 1 minute



// Update clock and date every second
setInterval(() => {
    const now = new Date();
    document.getElementById("current_time").innerText = now.toLocaleTimeString();
    document.getElementById("current_date").innerText = now.toLocaleDateString();
}, 1000);

// Update weather status based on rain_percent
function updateWeatherStatus(rainPercent){
    let status = "--";
    if(rainPercent <= 0){
        status = "Sunny";
    } else if(rainPercent <= 33){
        status = "Cloudy";
    } else {
        status = "Rainy";
    }
    document.getElementById("weather_status").innerText = status;
}
