
"use strict";

// =============================================
// SMART DATA ROLLOVER
// OPTION A: PREVIOUS ROLLOVER EXPIRES AFTER ONE DAY
// UPDATED ANALYTICS CHART
// =============================================


// 1. STORAGE

const STORAGE = {
    history: "rolloverHistory",
    profile: "userProfile",
    settings: "rolloverSettings",
    notifications: "notificationHistory"
};

function readStorage(key, fallback) {
    try {
        const value = localStorage.getItem(key);
        return value ? JSON.parse(value) : fallback;
    } catch (error) {
        console.error("Storage error:", key, error);
        return fallback;
    }
}

function writeStorage(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
        console.error("Unable to save:", key, error);
        alert("Unable to save data in browser storage.");
    }
}

let rolloverHistory = readStorage(STORAGE.history, []);
let notificationHistory = readStorage(STORAGE.notifications, []);

if (!Array.isArray(rolloverHistory)) rolloverHistory = [];
if (!Array.isArray(notificationHistory)) notificationHistory = [];

let usageChart = null;


// 2. GENERAL HELPERS

function getElement(id) {
    return document.getElementById(id);
}

function setText(id, value) {
    const element = getElement(id);
    if (element) element.textContent = value;
}

function getNumber(id, fallback = 0) {
    const element = getElement(id);

    if (!element || String(element.value).trim() === "") {
        return fallback;
    }

    const value = Number(element.value);
    return Number.isFinite(value) ? value : fallback;
}

function formatGB(value) {
    return Number(value || 0).toFixed(2) + " GB";
}

function getDateKey(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function formatDate(date) {
    if (!date) return "-";

    const parts = date.split("-");

    if (parts.length !== 3) return date;

    return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

function addDays(dateString, days) {
    const parts = dateString.split("-").map(Number);
    const date = new Date(parts[0], parts[1] - 1, parts[2]);

    date.setDate(date.getDate() + days);

    return getDateKey(date);
}

function saveHistory() {
    writeStorage(STORAGE.history, rolloverHistory);
}

function saveNotifications() {
    writeStorage(STORAGE.notifications, notificationHistory);
}


// 3. SETTINGS

function getSettings() {
    const settings = readStorage(STORAGE.settings, {
        cap: 2,
        enabled: true
    });

    return {
        cap: Math.max(0, Number(settings.cap) || 0),
        enabled: settings.enabled !== false
    };
}

function loadRolloverSettings() {
    const settings = getSettings();

    const cap = getElement("rolloverCap");
    const enabled = getElement("rolloverEnabled");

    if (cap) cap.value = String(settings.cap);
    if (enabled) enabled.checked = settings.enabled;
}

function saveRolloverSettings() {
    const previousSettings = getSettings();

    const cap = getNumber("rolloverCap", 2);
    const enabledElement = getElement("rolloverEnabled");
    const enabled = enabledElement ? enabledElement.checked : true;

    if (cap < 0) {
        setText("settingsMessage", "Rollover limit cannot be negative.");
        return;
    }

    writeStorage(STORAGE.settings, { cap, enabled });

    rebuildHistory();
    saveHistory();

    updateDashboard();
    displayHistory();
    updateAnalytics();

    setText(
        "settingsMessage",
        "Settings saved and rollover history recalculated successfully!"
    );

    recordNotification(
        "Rollover settings updated and history recalculated.",
        "Info"
    );

    if (previousSettings.enabled && !enabled) {
        recordNotification(
            "Rollover has been disabled. New rollover generation is stopped.",
            "Warning",
            "-",
            "rollover-disabled:settings"
        );
    } else if (!previousSettings.enabled && enabled) {
        recordNotification(
            "Rollover has been enabled successfully.",
            "Success",
            "-",
            "rollover-enabled:settings"
        );
    }
}


// 4. PROFILE

function saveProfile() {
    const nameElement = getElement("profileName");
    const mobileElement = getElement("profileMobile");
    const planElement = getElement("profilePlan");

    if (!nameElement || !mobileElement || !planElement) return;

    const name = nameElement.value.trim();
    const mobile = mobileElement.value.trim();
    const plan = planElement.value;

    if (!name || !mobile || !plan) {
        setText("profileMessage", "Please complete all profile fields.");
        return;
    }

    writeStorage(STORAGE.profile, { name, mobile, plan });

    setText("profileMessage", "Profile saved successfully!");

    recordNotification("Profile updated successfully.", "Success");
}

function loadProfile() {
    const profile = readStorage(STORAGE.profile, {});

    if (getElement("profileName")) {
        getElement("profileName").value = profile.name || "";
    }

    if (getElement("profileMobile")) {
        getElement("profileMobile").value = profile.mobile || "";
    }

    if (getElement("profilePlan")) {
        getElement("profilePlan").value = profile.plan || "2";
    }
}


// 5. NOTIFICATIONS

function recordNotification(
    message,
    level = "Info",
    usage = "-",
    eventKey = null
) {
    const now = new Date();

    if (eventKey) {
        notificationHistory = notificationHistory.filter(
            item => item.eventKey !== eventKey
        );
    }

    notificationHistory.unshift({
        date: getDateKey(now),
        time: now.toLocaleTimeString(),
        level,
        usage,
        message,
        eventKey: eventKey || null
    });

    notificationHistory = notificationHistory.slice(0, 100);

    saveNotifications();
    displayNotificationHistory();
}

function clearAutomaticDateNotifications(date) {
    const prefixes = [
        "daily-calculation:",
        "rollover-generated:",
        "rollover-expired:",
        "high-usage:",
        "rollover-disabled:"
    ];

    notificationHistory = notificationHistory.filter(item => {
        if (!item.eventKey) return true;

        return !prefixes.some(
            prefix => item.eventKey === prefix + date
        );
    });

    saveNotifications();
    displayNotificationHistory();
}

function generateCalculationNotifications(record) {
    const date = record.date;

    const usagePercentage = record.available > 0
        ? (record.used / record.available) * 100
        : 0;

    recordNotification(
        `Daily data calculation saved for ${formatDate(date)}.`,
        "Success",
        formatGB(record.used),
        `daily-calculation:${date}`
    );

    if (record.rollover > 0) {
        recordNotification(
            `${formatGB(record.rollover)} of new rollover generated for the next day.`,
            "Success",
            formatGB(record.rollover),
            `rollover-generated:${date}`
        );
    }

    if (record.expired > 0) {
        recordNotification(
            `${formatGB(record.expired)} of unused previous rollover expired.`,
            "Warning",
            formatGB(record.expired),
            `rollover-expired:${date}`
        );
    }

    if (usagePercentage >= 80) {
        recordNotification(
            `High data usage alert! You have used ${usagePercentage.toFixed(1)}% of your available data.`,
            "Warning",
            formatGB(record.used),
            `high-usage:${date}`
        );
    }

    if (!getSettings().enabled) {
        recordNotification(
            "Rollover is currently disabled. No new rollover will be generated.",
            "Warning",
            "-",
            `rollover-disabled:${date}`
        );
    }
}

function displayNotificationHistory() {
    const body = getElement("notificationHistoryBody");

    setText("notificationCount", notificationHistory.length);

    if (!body) return;

    body.innerHTML = "";

    if (notificationHistory.length === 0) {
        body.innerHTML =
            '<tr><td colspan="5">No notifications available.</td></tr>';
        return;
    }

    notificationHistory.forEach(item => {
        const row = document.createElement("tr");

        const values = [
            formatDate(item.date),
            item.time || "-",
            item.level || "Info",
            item.usage || "-",
            item.message || ""
        ];

        values.forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });

        body.appendChild(row);
    });
}

function clearNotificationHistory() {
    if (!confirm("Are you sure you want to clear notifications?")) return;

    notificationHistory = [];

    saveNotifications();
    displayNotificationHistory();

    alert("Notification history cleared successfully.");
}


// 6. MULTI-DAY ROLLOVER ENGINE

function calculateDay(record, previousRecord, settings) {
    const fresh = Number(record.total || 0);
    const used = Number(record.used || 0);

    let incoming = 0;

    if (
        settings.enabled &&
        previousRecord &&
        addDays(previousRecord.date, 1) === record.date
    ) {
        incoming = Number(previousRecord.rollover || 0);
    }

    const available = fresh + incoming;

    const usedFromPrevious = Math.min(used, incoming);

    const expired = Math.max(0, incoming - usedFromPrevious);

    const usedFromFresh = Math.max(0, used - usedFromPrevious);

    const invalidUsage = used > available;

    const freshRemaining = Math.max(0, fresh - usedFromFresh);

    const rollover = invalidUsage
        ? 0
        : settings.enabled
            ? Math.min(freshRemaining, settings.cap)
            : 0;

    const status = invalidUsage
        ? "Usage Exceeds Available"
        : rollover > 0
            ? "Successful"
            : "No Rollover";

    return {
        ...record,
        incoming,
        available,
        used,
        unused: freshRemaining,
        usedFromPrevious,
        usedFromFresh,
        expired,
        freshRemaining,
        rollover,
        tomorrow: fresh + rollover,
        status
    };
}

function rebuildHistory() {
    const settings = getSettings();

    const chronological = [...rolloverHistory].sort(
        (a, b) => a.date.localeCompare(b.date)
    );

    const rebuilt = [];

    chronological.forEach(record => {
        const previous = rebuilt.length
            ? rebuilt[rebuilt.length - 1]
            : null;

        rebuilt.push(calculateDay(record, previous, settings));
    });

    rolloverHistory = rebuilt.sort(
        (a, b) => b.date.localeCompare(a.date)
    );
}


// 7. DAILY DATA CALCULATION

function calculateData() {
    const dateElement = getElement("usageDate");

    if (!dateElement) {
        alert("Usage date field is missing from the HTML.");
        return;
    }

    const date = dateElement.value;
    const total = getNumber("totalData", -1);
    const used = getNumber("usedData", -1);

    if (!date) {
        alert("Please select a usage date.");
        return;
    }

    if (date > getDateKey()) {
        alert("Future dates cannot be used for this simulation.");
        return;
    }

    if (total <= 0 || used < 0) {
        alert("Please enter valid data allowance and usage.");
        return;
    }

    const settings = getSettings();

    const previousRecord = rolloverHistory.find(
        item => item.date === addDays(date, -1)
    );

    const incoming = settings.enabled && previousRecord
        ? Number(previousRecord.rollover || 0)
        : 0;

    const available = total + incoming;

    if (used > available) {
        alert(
            `Your total available data is ${formatGB(available)}. Usage cannot exceed this amount.`
        );
        return;
    }

    const newRecord = { date, total, used };

    const existingIndex = rolloverHistory.findIndex(
        item => item.date === date
    );

    if (existingIndex >= 0) {
        rolloverHistory[existingIndex] = newRecord;
    } else {
        rolloverHistory.push(newRecord);
    }

    rebuildHistory();
    saveHistory();

    const resultRecord = rolloverHistory.find(
        item => item.date === date
    );

    if (!resultRecord) return;

    displayCalculationResult(resultRecord);

    updateDashboard();
    displayHistory();
    updateAnalytics();

    clearAutomaticDateNotifications(date);
    generateCalculationNotifications(resultRecord);
}


// 8. CALCULATION RESULT

function displayCalculationResult(record) {
    setText("freshAllowance", formatGB(record.total));
    setText("previousRollover", formatGB(record.incoming));
    setText("availableData", formatGB(record.available));
    setText("usedDataResult", formatGB(record.used));
    setText("remainingData", formatGB(record.freshRemaining));
    setText("expiredData", formatGB(record.expired));
    setText("rolloverData", formatGB(record.rollover));
    setText("tomorrowBalance", formatGB(record.tomorrow));

    const percentage = record.available > 0
        ? (record.used / record.available) * 100
        : 0;

    setText("usagePercentage", percentage.toFixed(1) + "%");

    const progress = getElement("usageProgress");

    if (progress) {
        progress.style.width = Math.min(100, percentage) + "%";
    }

    const result = getElement("calculationResult");

    if (result) result.hidden = false;

    let message =
        "Daily rollover calculation completed successfully.";

    if (!getSettings().enabled) {
        message =
            "Rollover is disabled. No previous or new rollover is applied.";
    } else if (record.incoming > 0) {
        message =
            "Previous-day rollover was retrieved automatically. Any unused incoming rollover expires today.";
    } else {
        message =
            "No eligible previous-day rollover was found. Today's fresh data is used.";
    }

    setText("calculationMessage", message);
}


// 9. DASHBOARD

function updateSummaryCards() {
    const totalRollover = rolloverHistory.reduce(
        (sum, item) => sum + Number(item.rollover || 0),
        0
    );

    const latest = rolloverHistory[0];

    setText("totalRollover", formatGB(totalRollover));
    setText("totalRecords", rolloverHistory.length);
    setText("latestRollover", formatGB(latest ? latest.rollover : 0));
    setText(
        "dashboardTomorrowBalance",
        formatGB(latest ? latest.tomorrow : 0)
    );
}

function updateDashboard() {
    updateSummaryCards();
}


// 10. HISTORY

function renderHistoryTable(records) {
    const body = getElement("historyBody");

    if (!body) return;

    body.innerHTML = "";

    if (records.length === 0) {
        body.innerHTML =
            '<tr><td colspan="8">No records found.</td></tr>';
        return;
    }

    records.forEach(item => {
        const row = document.createElement("tr");

        const values = [
            formatDate(item.date),
            formatGB(item.total),
            formatGB(item.incoming),
            formatGB(item.available),
            formatGB(item.used),
            formatGB(item.expired),
            formatGB(item.rollover),
            item.status
        ];

        values.forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });

        body.appendChild(row);
    });
}

function displayHistory() {
    renderHistoryTable(rolloverHistory);
}

function filterHistory() {
    const filterElement = getElement("historyFilter");
    const dateElement = getElement("historyDate");

    const filter = filterElement ? filterElement.value : "all";
    const selectedDate = dateElement ? dateElement.value : "";

    const today = getDateKey();

    let records = [...rolloverHistory];

    if (filter === "successful") {
        records = records.filter(item => Number(item.rollover) > 0);
    }

    if (filter === "none") {
        records = records.filter(item => Number(item.rollover) <= 0);
    }

    if (filter === "week" || filter === "month") {
        const days = filter === "week" ? 7 : 30;
        const start = new Date();

        start.setHours(0, 0, 0, 0);
        start.setDate(start.getDate() - (days - 1));

        const startKey = getDateKey(start);

        records = records.filter(
            item => item.date >= startKey && item.date <= today
        );
    }

    if (selectedDate) {
        records = records.filter(item => item.date === selectedDate);
    }

    renderHistoryTable(records);
}

function resetHistoryFilter() {
    if (getElement("historyFilter")) {
        getElement("historyFilter").value = "all";
    }

    if (getElement("historyDate")) {
        getElement("historyDate").value = "";
    }

    displayHistory();
}


// 11. USAGE ANALYSIS

function updateComparison() {
    if (rolloverHistory.length === 0) {
        setText("averageDailyUsage", formatGB(0));
        setText("overallUtilisation", "0.0%");
        setText("highestUsageValue", formatGB(0));
        setText("lowestUsageValue", formatGB(0));
        setText("highestUsageDate", "-");
        setText("lowestUsageDate", "-");
        return;
    }

    const totalUsed = rolloverHistory.reduce(
        (sum, item) => sum + Number(item.used || 0),
        0
    );

    const totalAllowance = rolloverHistory.reduce(
        (sum, item) => sum + Number(item.total || 0),
        0
    );

    const average = totalUsed / rolloverHistory.length;

    const utilisation = totalAllowance > 0
        ? (totalUsed / totalAllowance) * 100
        : 0;

    const highest = rolloverHistory.reduce(
        (a, b) => Number(a.used) > Number(b.used) ? a : b
    );

    const lowest = rolloverHistory.reduce(
        (a, b) => Number(a.used) < Number(b.used) ? a : b
    );

    setText("averageDailyUsage", formatGB(average));
    setText("overallUtilisation", utilisation.toFixed(1) + "%");
    setText("highestUsageValue", formatGB(highest.used));
    setText("lowestUsageValue", formatGB(lowest.used));
    setText("highestUsageDate", formatDate(highest.date));
    setText("lowestUsageDate", formatDate(lowest.date));
}


// 12. ROLLOVER OVERVIEW

function updateRolloverOverview() {
    const count = rolloverHistory.length;

    const totalAllowance = rolloverHistory.reduce(
        (sum, item) => sum + Number(item.total || 0),
        0
    );

    const totalUsed = rolloverHistory.reduce(
        (sum, item) => sum + Number(item.used || 0),
        0
    );

    const totalRollover = rolloverHistory.reduce(
        (sum, item) => sum + Number(item.rollover || 0),
        0
    );

    const successfulDays = rolloverHistory.filter(
        item => Number(item.rollover || 0) > 0
    ).length;

    const successRate = count > 0
        ? (successfulDays / count) * 100
        : 0;

    setText("totalAllowance", formatGB(totalAllowance));
    setText("totalConsumed", formatGB(totalUsed));
    setText("totalRolloverGenerated", formatGB(totalRollover));
    setText("rolloverSuccessRate", successRate.toFixed(1) + "%");

    setText(
        "rolloverSuccessDays",
        `${successfulDays} of ${count} recorded days`
    );
}


// 13. MONTHLY SAVINGS

function updateMonthlySavings() {
    const now = new Date();

    const prefix =
        `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

    const records = rolloverHistory.filter(
        item => item.date && item.date.startsWith(prefix)
    );

    const total = records.reduce(
        (sum, item) => sum + Number(item.rollover || 0),
        0
    );

    const successful = records.filter(
        item => Number(item.rollover || 0) > 0
    ).length;

    const average = records.length ? total / records.length : 0;

    setText("monthlySaved", formatGB(total));
    setText("monthlyDays", successful);
    setText("monthlyAverage", formatGB(average));
}


// 14. PREDICTION

function predictUsage() {
    if (rolloverHistory.length === 0) {
        setText("predictedUsage", "Not enough data");
        setText("predictedRemaining", "-");
        setText(
            "predictionMessage",
            "Please calculate your data usage first."
        );
        return;
    }

    const recent = rolloverHistory.slice(0, 7);

    const average = recent.reduce(
        (sum, item) => sum + Number(item.used || 0),
        0
    ) / recent.length;

    const latest = rolloverHistory[0];

    const estimatedRemaining = Math.max(
        0,
        Number(latest.total) - average
    );

    setText("predictedUsage", formatGB(average));
    setText("predictedRemaining", formatGB(estimatedRemaining));

    setText(
        "predictionMessage",
        `Estimate based on ${recent.length} recorded day(s). This is a historical average, not a guaranteed forecast.`
    );

    recordNotification(
        "Usage prediction generated.",
        "Info",
        formatGB(average)
    );
}


// 15. RECOMMENDATIONS

function generateRecommendations() {
    const list = getElement("recommendationList");

    if (!list) return;

    list.innerHTML = "";

    if (rolloverHistory.length === 0) {
        setText("recommendationLevel", "Waiting for data");
        setText("recommendationTitle", "No usage records available.");
        setText(
            "recommendationMessage",
            "Calculate your data usage first."
        );
        return;
    }

    const latest = rolloverHistory[0];

    const percentage = latest.available > 0
        ? (latest.used / latest.available) * 100
        : 0;

    let level = "Normal Usage";
    let title = "Your usage is within the allowance.";

    const messages = [];

    if (percentage >= 90) {
        level = "High Usage";
        title = "Your data consumption is high.";

        messages.push(
            "Review high-data activities such as video streaming."
        );

        messages.push(
            "Check automatic application updates and downloads."
        );

    } else if (percentage >= 70) {
        level = "Moderate Usage";
        title = "Monitor your remaining data.";

        messages.push(
            "Keep an eye on your daily data consumption."
        );

        messages.push(
            "Use Wi-Fi for large downloads when available."
        );

    } else {
        messages.push(
            "Your recorded usage is within your available allowance."
        );

        messages.push(
            "Continue checking your daily data consumption."
        );
    }

    messages.push(
        `New rollover generated: ${formatGB(latest.rollover)}.`
    );

    messages.push(
        `Previous rollover expired: ${formatGB(latest.expired)}.`
    );

    setText("recommendationLevel", level);
    setText("recommendationTitle", title);

    setText(
        "recommendationMessage",
        "Suggestions generated using your latest recorded data."
    );

    messages.forEach(message => {
        const li = document.createElement("li");
        li.textContent = message;
        list.appendChild(li);
    });

    recordNotification(
        "Smart recommendations generated.",
        "Info",
        formatGB(latest.used)
    );
}


// 16. DAILY GOAL

function checkUsageGoal() {
    const goal = getNumber("dailyGoal", -1);

    if (goal <= 0) {
        setText("goalResult", "Please enter a valid daily goal.");
        return;
    }

    if (rolloverHistory.length === 0) {
        setText(
            "goalResult",
            "Please calculate your data usage first."
        );
        return;
    }

    const latest = rolloverHistory[0];
    const used = Number(latest.used);

    if (used <= goal) {
        setText(
            "goalResult",
            `Goal achieved! You used ${formatGB(used)} and have ${formatGB(goal - used)} remaining within your goal.`
        );
    } else {
        setText(
            "goalResult",
            `You exceeded your goal by ${formatGB(used - goal)}.`
        );
    }
}


// 17. UPDATED ANALYTICS CHART

function updateCharts() {
    const canvas = getElement("usageChart");
    const message = getElement("chartMessage");

    if (!canvas) {
        console.error("Analytics canvas #usageChart was not found.");
        return;
    }

    if (typeof Chart === "undefined") {
        if (message) {
            message.textContent =
                "Chart.js could not load. Check your internet connection and refresh the page.";
        }

        console.error("Chart.js is unavailable.");
        return;
    }

    // Keep the latest seven records in chronological order.

    const recent = [...rolloverHistory]
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-7);

    // Remove the previous chart before creating an updated one.

    if (usageChart) {
        usageChart.destroy();
        usageChart = null;
    }

    if (recent.length === 0) {
        if (message) {
            message.textContent =
                "No usage records available. Calculate and save daily usage to display the graph.";
        }

        return;
    }

    if (message) {
        message.textContent =
            `Showing ${recent.length} recorded day(s). Latest seven records are displayed.`;
    }

    const context = canvas.getContext("2d");

    if (!context) {
        if (message) {
            message.textContent =
                "Unable to create the chart. Please refresh the dashboard.";
        }

        return;
    }

    usageChart = new Chart(context, {
        type: "bar",

        data: {
            labels: recent.map(item => formatDate(item.date)),

            datasets: [
                {
                    type: "bar",
                    label: "Daily Data Used (GB)",

                    data: recent.map(
                        item => Number(item.used || 0)
                    ),

                    backgroundColor: "rgba(54, 104, 190, 0.80)",
                    borderColor: "#3668be",
                    borderWidth: 1,
                    borderRadius: 5
                },

                {
                    type: "bar",
                    label: "Fresh Data Remaining (GB)",

                    data: recent.map(
                        item => Number(item.freshRemaining || 0)
                    ),

                    backgroundColor: "rgba(35, 166, 125, 0.80)",
                    borderColor: "#23a67d",
                    borderWidth: 1,
                    borderRadius: 5
                },

                {
                    type: "line",
                    label: "New Rollover Generated (GB)",

                    data: recent.map(
                        item => Number(item.rollover || 0)
                    ),

                    borderColor: "#8055c7",
                    backgroundColor: "#8055c7",

                    pointBackgroundColor: "#8055c7",
                    pointBorderColor: "#ffffff",
                    pointBorderWidth: 2,
                    pointRadius: 5,
                    pointHoverRadius: 7,

                    borderWidth: 3,
                    tension: 0.25,

                    fill: false
                }
            ]
        },

        options: {
            responsive: true,
            maintainAspectRatio: false,

            interaction: {
                mode: "index",
                intersect: false
            },

            plugins: {
                legend: {
                    display: true,
                    position: "top"
                },

                tooltip: {
                    enabled: true
                }
            },

            scales: {
                x: {
                    title: {
                        display: true,
                        text: "Usage Date"
                    }
                },

                y: {
                    beginAtZero: true,

                    title: {
                        display: true,
                        text: "Data (GB)"
                    },

                    ticks: {
                        precision: 2
                    }
                }
            }
        }
    });
}


// 18. UPDATE ALL ANALYTICS

function updateAnalytics() {
    updateComparison();
    updateRolloverOverview();
    updateMonthlySavings();
    updateCharts();
}


// 19. CSV REPORT

function downloadReport() {
    if (rolloverHistory.length === 0) {
        alert("No history available to download.");
        return;
    }

    const rows = [
        [
            "Date",
            "Fresh Allowance",
            "Previous Rollover",
            "Total Available",
            "Used",
            "Expired Previous Rollover",
            "New Rollover",
            "Tomorrow Balance",
            "Status"
        ],

        ...rolloverHistory.map(item => [
            item.date,
            item.total,
            item.incoming,
            item.available,
            item.used,
            item.expired,
            item.rollover,
            item.tomorrow,
            item.status
        ])
    ];

    const csv = rows.map(row =>
        row.map(value =>
            `"${String(value ?? "").replace(/"/g, '""')}"`
        ).join(",")
    ).join("\n");

    const blob = new Blob(
        ["\uFEFF" + csv],
        { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "Smart_Data_Rollover_Report.csv";

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
}


// 20. PDF REPORT

function downloadPDFReport() {
    if (rolloverHistory.length === 0) {
        alert("No history available to download.");
        return;
    }

    if (!window.jspdf || !window.jspdf.jsPDF) {
        alert("PDF library is unavailable. Check your internet connection.");
        return;
    }

    const { jsPDF } = window.jspdf;

    const doc = new jsPDF({ orientation: "landscape" });

    doc.setFontSize(18);
    doc.text("Smart Data Rollover Report", 15, 18);

    doc.setFontSize(10);
    doc.text("Multi-Day Rollover Simulation", 15, 26);

    doc.text(
        "Generated: " + new Date().toLocaleString(),
        15,
        33
    );

    const headers = [[
        "Date",
        "Fresh",
        "Previous",
        "Available",
        "Used",
        "Expired",
        "New Rollover",
        "Status"
    ]];

    const body = rolloverHistory.map(item => [
        item.date,
        Number(item.total || 0).toFixed(2),
        Number(item.incoming || 0).toFixed(2),
        Number(item.available || 0).toFixed(2),
        Number(item.used || 0).toFixed(2),
        Number(item.expired || 0).toFixed(2),
        Number(item.rollover || 0).toFixed(2),
        item.status
    ]);

    if (typeof doc.autoTable === "function") {
        doc.autoTable({
            head: headers,
            body,
            startY: 42,
            styles: { fontSize: 8 }
        });
    } else {
        let y = 45;

        body.forEach(row => {
            if (y > 185) {
                doc.addPage();
                y = 20;
            }

            doc.setFontSize(8);
            doc.text(row.join(" | "), 10, y);
            y += 8;
        });
    }

    doc.save("Smart_Data_Rollover_Report.pdf");
}


// 21. CLEAR HISTORY

function clearHistory() {
    if (!confirm("Are you sure you want to clear all rollover history?")) {
        return;
    }

    rolloverHistory = [];

    saveHistory();
    displayHistory();

    updateDashboard();
    updateAnalytics();

    const result = getElement("calculationResult");

    if (result) result.hidden = true;

    setText("predictedUsage", "Not enough data");
    setText("predictedRemaining", "-");

    setText(
        "predictionMessage",
        "Calculate your usage to view an estimate."
    );

    setText("recommendationLevel", "Waiting for data");

    setText(
        "recommendationTitle",
        "Your recommendations will appear here."
    );

    setText(
        "recommendationMessage",
        "Calculate your data usage to get recommendations."
    );

    if (getElement("recommendationList")) {
        getElement("recommendationList").innerHTML = "";
    }

    setText(
        "goalResult",
        "Your daily goal result will appear here."
    );

    recordNotification("Rollover history cleared.", "Info");

    alert("History cleared successfully.");
}


// 22. INITIALIZE APPLICATION

function initializeDashboard() {
    loadProfile();
    loadRolloverSettings();

    const usageDate = getElement("usageDate");

    if (usageDate) {
        usageDate.value = getDateKey();
        usageDate.max = getDateKey();
    }

    rebuildHistory();
    saveHistory();

    displayHistory();
    displayNotificationHistory();

    updateDashboard();
    updateAnalytics();

    console.log(
        "Smart Data Rollover automatic multi-day simulation initialized."
    );
}


// 23. GLOBAL FUNCTION REGISTRATION

window.saveProfile = saveProfile;
window.saveRolloverSettings = saveRolloverSettings;
window.calculateData = calculateData;
window.filterHistory = filterHistory;
window.resetHistoryFilter = resetHistoryFilter;
window.predictUsage = predictUsage;
window.generateRecommendations = generateRecommendations;
window.checkUsageGoal = checkUsageGoal;
window.downloadReport = downloadReport;
window.downloadPDFReport = downloadPDFReport;
window.clearHistory = clearHistory;
window.clearNotificationHistory = clearNotificationHistory;


// 24. START APPLICATION

if (document.readyState === "loading") {
    document.addEventListener(
        "DOMContentLoaded",
        initializeDashboard
    );
} else {
    initializeDashboard();
}

console.log(
    "Smart Data Rollover JavaScript loaded successfully."
);
