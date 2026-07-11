// Observability Dashboard - ECharts 5.x

const state = {
    username: 'alfred',
    view: 'heatmap',
    currentDate: new Date(),
    chart: null,
    rawData: []
};

// Action type configurations - Updated colors
const ACTION_CONFIG = {
    audio_play: { 
        label: 'Audio Play', 
        color: '#4F46E5',
        key: 'audio'
    },
    definition_view: { 
        label: 'Definition View', 
        color: '#8B5CF6',
        key: 'definition'
    },
    word_mark: { 
        label: 'Word Mark', 
        color: '#EC4899',
        key: 'mark'
    },
    word_unmark: { 
        label: 'Word Unmark', 
        color: '#22D3EE',
        key: 'unmark'
    },
    example_view: { 
        label: 'Example View', 
        color: '#F97316',
        key: 'example'
    }
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// Sync view buttons with state.view
function updateViewButtons() {
    $$('.btn[data-view]').forEach(b => b.classList.remove('active'));
    $(`.btn[data-view="${state.view}"]`).classList.add('active');
}

// Format date as YYYY-MM-DD
function formatDate(date) {
    return date.toISOString().split('T')[0];
}

// Get date range label based on view
function getDateRangeLabel(date, view) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    
    if (view === 'daily') {
        return `${year}-${month}-${day}`;
    } else if (view === 'weekly') {
        const startOfWeek = new Date(date);
        startOfWeek.setDate(date.getDate() - date.getDay() + 1);
        const endOfWeek = new Date(startOfWeek);
        endOfWeek.setDate(startOfWeek.getDate() + 6);
        return `${formatDate(startOfWeek)} ~ ${formatDate(endOfWeek)}`;
    } else if (view === 'monthly') {
        return `${year}-${month}`;
    } else {
        return 'Last 365 Days';
    }
}

// Navigate date
function navigateDate(direction) {
    const newDate = new Date(state.currentDate);
    
    if (state.view === 'daily') {
        newDate.setDate(newDate.getDate() + direction);
    } else if (state.view === 'weekly') {
        newDate.setDate(newDate.getDate() + (direction * 7));
    } else if (state.view === 'monthly') {
        newDate.setMonth(newDate.getMonth() + direction);
    } else {
        newDate.setFullYear(newDate.getFullYear() + direction);
    }
    
    state.currentDate = newDate;
    updateDateDisplay();
    loadData();
}

// Update date display
function updateDateDisplay() {
    $('#date-display').textContent = getDateRangeLabel(state.currentDate, state.view);
}

// Fetch data from API
async function loadData() {
    const params = new URLSearchParams({
        username: state.username,
        view: state.view,
        date: formatDate(state.currentDate)
    });
    
    try {
        const response = await fetch(`/v1/observability/data?${params}`);
        const data = await response.json();
        
        if (data.success) {
            state.rawData = data.data || [];
            updateStats(state.rawData);
            renderChart(state.rawData);
        } else {
            showToast('Failed to load data');
        }
    } catch (error) {
        console.error('Load error:', error);
        showToast('Failed to load data');
    }
}

// Update stats cards with animation
function updateStats(data) {
    const totals = {
        audio_play: 0,
        definition_view: 0,
        word_mark: 0,
        word_unmark: 0,
        example_view: 0
    };
    
    data.forEach(item => {
        Object.entries(item.actions).forEach(([action, count]) => {
            if (totals[action] !== undefined) {
                totals[action] += count;
            }
        });
    });
    
    // Animate numbers
    animateNumber('#stat-audio', totals.audio_play);
    animateNumber('#stat-definition', totals.definition_view);
    animateNumber('#stat-mark', totals.word_mark);
    animateNumber('#stat-unmark', totals.word_unmark);
    animateNumber('#stat-example', totals.example_view);
}

// Animate number counting
function animateNumber(selector, target) {
    const el = $(selector);
    const current = parseInt(el.textContent.replace(/,/g, '')) || 0;
    const diff = target - current;
    const duration = 500;
    const steps = 20;
    const increment = diff / steps;
    let step = 0;
    
    if (diff === 0) return;
    
    const timer = setInterval(() => {
        step++;
        const value = Math.round(current + increment * step);
        el.textContent = value.toLocaleString();
        
        if (step >= steps) {
            clearInterval(timer);
            el.textContent = target.toLocaleString();
        }
    }, duration / steps);
}

// Render chart with ECharts
function renderChart(data) {
    const chartEl = $('#chart');
    
    // Initialize or get existing chart
    if (!state.chart) {
        state.chart = echarts.init(chartEl);
    }
    
    // Handle heatmap view
    if (state.view === 'heatmap') {
        $('#chart-title').textContent = 'Yearly Activity Heatmap';
        renderHeatmap(data);
        return;
    }
    
    $('#chart-title').textContent = `${state.view.charAt(0).toUpperCase() + state.view.slice(1)} Activity`;
    
    // Prepare data for stacked bar chart
    const labels = data.map(item => {
        if (item.time) return item.time;
        const date = new Date(item.date);
        return `${date.getMonth() + 1}/${date.getDate()}`;
    });
    
    const series = Object.entries(ACTION_CONFIG).map(([key, config]) => ({
        name: config.label,
        type: 'bar',
        stack: 'total',
        data: data.map(item => item.actions[key] || 0),
        itemStyle: {
            color: config.color,
            borderRadius: [0, 0, 0, 0]
        },
        emphasis: {
            itemStyle: {
                shadowBlur: 10,
                shadowColor: 'rgba(0, 0, 0, 0.3)'
            }
        }
    }));
    
    // Apply border radius to top of stack (only top corners, 6px)
    series[series.length - 1].itemStyle.borderRadius = [6, 6, 0, 0];
    
    const option = {
        backgroundColor: 'transparent',
        tooltip: {
            trigger: 'axis',
            axisPointer: {
                type: 'shadow'
            },
            backgroundColor: 'rgba(30, 41, 59, 0.95)',
            borderColor: '#475569',
            textStyle: {
                color: '#f1f5f9'
            },
            formatter: (params) => {
                let total = 0;
                let html = `<div style="font-weight: 600; margin-bottom: 8px;">${params[0].axisValue}</div>`;
                params.forEach(param => {
                    if (param.value > 0) {
                        html += `<div style="display: flex; align-items: center; gap: 8px; margin: 4px 0;">
                            <span style="display: inline-block; width: 10px; height: 10px; border-radius: 2px; background: ${param.color}"></span>
                            <span>${param.seriesName}: ${param.value}</span>
                        </div>`;
                        total += param.value;
                    }
                });
                html += `<div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid #475569; font-weight: 600;">Total: ${total}</div>`;
                return html;
            }
        },
        legend: {
            show: false
        },
        grid: {
            left: '3%',
            right: '4%',
            bottom: '3%',
            top: '3%',
            containLabel: true
        },
        xAxis: {
            type: 'category',
            data: labels,
            axisLine: {
                lineStyle: {
                    color: '#475569'
                }
            },
            axisLabel: {
                color: '#94a3b8'
            }
        },
        yAxis: {
            type: 'value',
            minInterval: 1,
            axisLine: {
                lineStyle: {
                    color: '#475569'
                }
            },
            axisLabel: {
                color: '#94a3b8'
            },
            splitLine: {
                lineStyle: {
                    color: '#334155'
                }
            }
        },
        series: series,
        animationDuration: 500,
        animationEasing: 'cubicOut'
    };
    
    state.chart.setOption(option, true);
    
    // Resize handler
    window.addEventListener('resize', () => {
        state.chart && state.chart.resize();
    });
}

// Render GitHub-style calendar heatmap with piecewise color
function renderHeatmap(data) {
    const chartEl = $('#chart');

    // Prepare calendar data (show total of all actions)
    const calendarData = [];
    const year = state.currentDate.getFullYear();

    // Generate all dates for the year
    const startDate = new Date(year, 0, 1);
    const endDate = new Date(year, 11, 31);

    // Create a map of date -> total actions AND breakdown
    const dateMap = {};
    const dateBreakdown = {}; // Store full breakdown for tooltip

    data.forEach(item => {
        const dateStr = item.date;
        let total = 0;

        // Store the full actions breakdown
        dateBreakdown[dateStr] = {};

        Object.entries(item.actions).forEach(([action, count]) => {
            total += count;
            dateBreakdown[dateStr][action] = count;
        });

        dateMap[dateStr] = total;
    });
    
    // Fill in all dates
    for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
        const dateStr = formatDate(d);
        const count = dateMap[dateStr] || 0;
        calendarData.push([dateStr, count]);
    }
    
    // Piecewise color mapping for heatmap (cyan theme)
    const pieces = [
        { min: 0, max: 0, label: '0', color: '#ECEFF1' },
        { min: 1, max: 500, label: '1-500', color: '#4FC3F7' },
        { min: 501, max: 1000, label: '501-1000', color: '#66BB6A' },
        { min: 1001, max: 1500, label: '1001-1500', color: '#FFEB3B' },
        { min: 1501, max: 2000, label: '1501-2000', color: '#FF9800' },
        { min: 2001, label: '2000+', color: '#F44336' }
    ];
    
    const option = {
        backgroundColor: 'transparent',
        tooltip: {
            formatter: (params) => {
                const [date, count] = params.value;
                const breakdown = dateBreakdown[date];
                
                let html = `<div style="font-weight: 600; margin-bottom: 8px;">${date}</div>`;
                html += `<div style="font-weight: 600; margin-bottom: 8px;">Total: ${count}</div>`;
                
                if (breakdown && Object.keys(breakdown).length > 0) {
                    Object.entries(breakdown).forEach(([action, actionCount]) => {
                        const config = ACTION_CONFIG[action];
                        if (config && actionCount > 0) {
                            html += `<div style="display: flex; align-items: center; gap: 8px; margin: 4px 0;">
                                <span style="display: inline-block; width: 10px; height: 10px; border-radius: 2px; background: ${config.color}"></span>
                                <span>${config.label}: ${actionCount}</span>
                            </div>`;
                        }
                    });
                }
                
                return html;
            },
            backgroundColor: 'rgba(30, 41, 59, 0.95)',
            borderColor: '#475569',
            textStyle: {
                color: '#f1f5f9'
            }
        },
        visualMap: {
            min: 0,
            max: 3000,
            type: 'piecewise',
            pieces: pieces,
            orient: 'horizontal',
            left: 'center',
            top: 0,
            itemWidth: 15,
            itemHeight: 15,
            show: true,
            textStyle: {
                color: '#94a3b8',
                fontSize: 12
            }
        },
        calendar: {
            top: 60,
            left: 30,
            right: 30,
            bottom: 20,
            cellSize: ['auto', 14],
            range: year,
            itemStyle: {
                borderWidth: 2,
                borderColor: '#1e293b',
                borderRadius: 2
            },
            yearLabel: {
                show: false
            },
            monthLabel: {
                color: '#94a3b8',
                fontSize: 12
            },
            dayLabel: {
                firstDay: 1,
                color: '#94a3b8',
                fontSize: 11
            },
            splitLine: {
                show: true,
                lineStyle: {
                    color: '#1e293b',
                    width: 2
                }
            }
        },
        series: [{
            type: 'heatmap',
            coordinateSystem: 'calendar',
            data: calendarData,
            itemStyle: {
                borderRadius: 2
            }
        }],
        animationDuration: 500
    };
    
    state.chart.setOption(option, true);
    state.chart.resize();
    
    // Add click event to navigate to day view
    state.chart.on('click', (params) => {
        if (params.componentType === 'series' && params.seriesType === 'heatmap') {
            const clickedDate = params.value[0];
            // Parse date and switch to daily view
            const dateParts = clickedDate.split('-');
            state.currentDate = new Date(parseInt(dateParts[0]), parseInt(dateParts[1]) - 1, parseInt(dateParts[2]));

            // Switch view to daily
            state.view = 'daily';
            updateViewButtons();

            // Update display and load data
            updateDateDisplay();
            loadData();

            showToast(`Viewing ${clickedDate}`);
        }
    });
}

// Export to CSV
function exportCSV() {
    const data = state.rawData;
    if (!data || data.length === 0) {
        showToast('No data to export');
        return;
    }
    
    // Build CSV content
    let csv = 'Date,Audio Play,Definition View,Word Mark,Word Unmark,Example View,Total\n';
    
    data.forEach(item => {
        const actions = item.actions;
        const total = (actions.audio_play || 0) + 
                      (actions.definition_view || 0) + 
                      (actions.word_mark || 0) + 
                      (actions.word_unmark || 0) + 
                      (actions.example_view || 0);
        
        const label = item.time || item.date;
        csv += `${label},${actions.audio_play || 0},${actions.definition_view || 0},${actions.word_mark || 0},${actions.word_unmark || 0},${actions.example_view || 0},${total}\n`;
    });
    
    // Download
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    
    link.setAttribute('href', url);
    link.setAttribute('download', `dragon-english-activity-${formatDate(state.currentDate)}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    showToast('CSV exported successfully!');
}

// Export to PNG
function exportPNG() {
    if (!state.chart) {
        showToast('No chart to export');
        return;
    }
    
    const url = state.chart.getDataURL({
        type: 'png',
        pixelRatio: 2,
        backgroundColor: '#1e293b'
    });
    
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `dragon-english-chart-${formatDate(state.currentDate)}.png`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    showToast('PNG exported successfully!');
}

// Show toast notification
function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 2500);
}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    // Initialize chart
    state.chart = echarts.init($('#chart'));

    // View buttons
    $$('.btn[data-view]').forEach(btn => {
        btn.addEventListener('click', () => {
            state.view = btn.dataset.view;
            updateViewButtons();
            updateDateDisplay();
            loadData();
        });
    });

    // Date navigation
    $('#prev-date').addEventListener('click', () => navigateDate(-1));
    $('#next-date').addEventListener('click', () => navigateDate(1));
    $('#refresh-btn').addEventListener('click', () => {
        const btn = $('#refresh-btn');
        btn.style.animation = 'spin 0.6s linear';
        loadData().then(() => {
            btn.style.animation = '';
            showToast('Data refreshed!');
        });
    });

    // User button
    $('#user-btn').addEventListener('click', () => {
        showToast('Current user: alfred');
    });

    // Export buttons
    $('#export-csv').addEventListener('click', exportCSV);
    $('#export-png').addEventListener('click', exportPNG);

    // Resize handler
    window.addEventListener('resize', () => {
        state.chart && state.chart.resize();
    });

    // Initial load - sync buttons and load data
    updateViewButtons();
    updateDateDisplay();
    loadData();
});