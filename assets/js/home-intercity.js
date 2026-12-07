(function () {
    var tripsById = {};
    var routeOriginDestinations = [];

    /** Trip fields (origin, destination, dropoff_location, allowed_items,
     * pickup point names) are staff-entered text with no HTML sanitization
     * server-side - only trim() (see IntercityTripController::create()).
     * Every one of them ends up in an innerHTML string below (directly, or
     * via jsT()'s own unescaped {placeholder} substitution), so each must
     * be escaped here first or a trip published with e.g.
     * destination = '<img src=x onerror=...>' would execute for every
     * visitor loading the homepage. */
    function escapeHtml(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    /** Departure as "30 Oct, 10:49". Browsers ship no Kinyarwanda date data
     * (they silently fall back to US English), so rw month names are ours. */
    var RW_MONTHS = ['Mut.', 'Gas.', 'Wer.', 'Mat.', 'Gic.', 'Kam.', 'Nya.', 'Kan.', 'Nze.', 'Ukw.', 'Ugu.', 'Uku.'];
    function formatWhen(d) {
        if (SAFELINE_LANG !== 'rw') {
            return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        }
        var pad = function (n) { return (n < 10 ? '0' : '') + n; };
        return d.getDate() + ' ' + RW_MONTHS[d.getMonth()] + ', ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    }

    /** Only used today to keep the Private VIP hero panel (which has no
     * search widget of its own - a Private VIP car has no fixed schedule to
     * search by) populated with the soonest-departing one, and to keep
     * tripsById warm for it. The shared/fixed-schedule side no longer
     * browses this unfiltered list at all - see searchIntercityTrips(). */
    function loadTrips(attempt) {
        fetch(SAFELINE_API_BASE + '/public/intercity-trips')
            .then(function (r) {
                if (!r.ok) throw new Error('bad status');
                return r.json();
            })
            .then(function (result) {
                var trips = (result && result.success && result.data) || [];
                trips.forEach(function (t) { tripsById[t.id] = t; });
                var privateTrips = trips.filter(function (t) { return t.trip_type === 'private_vip'; });
                renderPrivateHeroPanel(privateTrips);
            })
            .catch(function () {
                if (attempt < 2) setTimeout(function () { loadTrips(attempt + 1); }, 1200);
            });
    }

    /** Distinct {origin, destination} pairs currently served by an active
     * fixed-schedule route - populates the search widget's two dropdowns.
     * Independent of loadTrips()/tripsById entirely. */
    function loadRouteOptions() {
        var originSelect = document.getElementById('intercity_search_origin');
        if (!originSelect) return; // this page has no search widget (shouldn't happen, but keeps this harmless if it's ever missing)

        initDatePickerDefault();

        fetch(SAFELINE_API_BASE + '/public/intercity-routes')
            .then(function (r) { return r.json(); })
            .then(function (result) {
                routeOriginDestinations = (result && result.success && result.data) || [];
                var origins = [];
                routeOriginDestinations.forEach(function (r) {
                    if (origins.indexOf(r.origin) === -1) origins.push(r.origin);
                });
                originSelect.innerHTML = '<option value="">' + jsT('ic_search_choose_origin') + '</option>' +
                    origins.map(function (o) { return '<option value="' + escapeHtml(o) + '">' + escapeHtml(o) + '</option>'; }).join('');
                updateDestinationOptions();
            })
            .catch(function () {});
    }

    /** Destination options are scoped to whichever origin is currently
     * selected (or every known destination if none is picked yet). */
    function updateDestinationOptions() {
        var originSelect = document.getElementById('intercity_search_origin');
        var destinationSelect = document.getElementById('intercity_search_destination');
        if (!originSelect || !destinationSelect) return;
        var origin = originSelect.value;
        var destinations = [];
        routeOriginDestinations.forEach(function (r) {
            if ((!origin || r.origin === origin) && destinations.indexOf(r.destination) === -1) {
                destinations.push(r.destination);
            }
        });
        destinationSelect.innerHTML = '<option value="">' + jsT('ic_search_choose_destination') + '</option>' +
            destinations.map(function (d) { return '<option value="' + escapeHtml(d) + '">' + escapeHtml(d) + '</option>'; }).join('');
    }

    // Custom date picker for the search widget ----------------------------
    // A plain <input type="date"> can't grey out individual weekdays, but
    // most schedule slots only generate a few days ahead (see
    // IntercityOccurrenceGenerator::HORIZON_DAYS) while a slot can carry
    // its own longer horizon (migration 0066 - e.g. a Sunday-only slot kept
    // bookable weeks out). So only the near-term rolling window plus any
    // Sunday are selectable here - everything else would always come back
    // empty anyway.
    var DATE_PICKER_NEAR_DAYS = 2; // matches the generator's own default horizon
    var DATE_PICKER_CEILING_DAYS = 60;
    var datePickerViewMonth = null; // first-of-month Date currently shown

    function isDateSelectable(date) {
        var today = new Date();
        today.setHours(0, 0, 0, 0);
        var diffDays = Math.round((date - today) / 86400000);
        if (diffDays < 0 || diffDays > DATE_PICKER_CEILING_DAYS) return false;
        return diffDays <= DATE_PICKER_NEAR_DAYS || date.getDay() === 0;
    }

    function dateToStr(d) {
        var pad = function (n) { return (n < 10 ? '0' : '') + n; };
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }

    function formatDateDisplay(d) {
        return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    }

    function renderDatePickerCalendar() {
        var panel = document.getElementById('intercity_search_date_calendar');
        if (!panel || !datePickerViewMonth) return;
        var year = datePickerViewMonth.getFullYear();
        var month = datePickerViewMonth.getMonth();
        var monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
        var firstDay = new Date(year, month, 1);
        var startOffset = firstDay.getDay();
        var daysInMonth = new Date(year, month + 1, 0).getDate();
        var selectedStr = document.getElementById('intercity_search_date').value;

        var today = new Date();
        today.setHours(0, 0, 0, 0);
        var ceiling = new Date(today.getTime() + DATE_PICKER_CEILING_DAYS * 86400000);
        var minMonth = new Date(today.getFullYear(), today.getMonth(), 1);
        var maxMonth = new Date(ceiling.getFullYear(), ceiling.getMonth(), 1);
        var canPrev = datePickerViewMonth > minMonth;
        var canNext = datePickerViewMonth < maxMonth;

        var dowLabels = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
        var html = '<div class="intercity-date-calendar__head">' +
            '<button type="button" id="intercity_date_prev"' + (canPrev ? '' : ' disabled') + '>&larr;</button>' +
            '<span class="intercity-date-calendar__title">' + monthNames[month] + ' ' + year + '</span>' +
            '<button type="button" id="intercity_date_next"' + (canNext ? '' : ' disabled') + '>&rarr;</button>' +
            '</div><div class="intercity-date-calendar__grid">';
        dowLabels.forEach(function (l) { html += '<div class="intercity-date-calendar__dow">' + l + '</div>'; });
        for (var i = 0; i < startOffset; i++) html += '<div></div>';
        for (var day = 1; day <= daysInMonth; day++) {
            var d = new Date(year, month, day);
            var dStr = dateToStr(d);
            var selectable = isDateSelectable(d);
            var classes = 'intercity-date-calendar__day' + (dStr === selectedStr ? ' is-selected' : '');
            html += '<button type="button" class="' + classes + '" data-date="' + dStr + '"' + (selectable ? '' : ' disabled') + '>' + day + '</button>';
        }
        html += '</div>';
        panel.innerHTML = html;
    }

    function openDatePicker() {
        var panel = document.getElementById('intercity_search_date_calendar');
        if (!panel) return;
        var current = document.getElementById('intercity_search_date').value;
        var base = current ? new Date(current + 'T00:00:00') : new Date();
        datePickerViewMonth = new Date(base.getFullYear(), base.getMonth(), 1);
        renderDatePickerCalendar();
        panel.hidden = false;
    }

    function closeDatePicker() {
        var panel = document.getElementById('intercity_search_date_calendar');
        if (panel) panel.hidden = true;
    }

    function selectDate(dStr) {
        document.getElementById('intercity_search_date').value = dStr;
        document.getElementById('intercity_search_date_display').value = formatDateDisplay(new Date(dStr + 'T00:00:00'));
        closeDatePicker();
    }

    /** Defaults the field to today - today is always selectable (it's within the near-term window regardless of weekday). */
    function initDatePickerDefault() {
        var hiddenField = document.getElementById('intercity_search_date');
        if (!hiddenField || hiddenField.value) return;
        selectDate(dateToStr(new Date()));
    }

    document.addEventListener('click', function (e) {
        if (e.target.closest('#intercity_date_prev')) {
            datePickerViewMonth.setMonth(datePickerViewMonth.getMonth() - 1);
            renderDatePickerCalendar();
            return;
        }
        if (e.target.closest('#intercity_date_next')) {
            datePickerViewMonth.setMonth(datePickerViewMonth.getMonth() + 1);
            renderDatePickerCalendar();
            return;
        }
        var dayBtn = e.target.closest('.intercity-date-calendar__day');
        if (dayBtn && !dayBtn.disabled) {
            selectDate(dayBtn.dataset.date);
            return;
        }
        if (e.target.closest('#intercity_search_date_display')) {
            openDatePicker();
            return;
        }
        if (!e.target.closest('#intercity_search_date_calendar')) {
            closeDatePicker();
        }
    });

    /** The actual search: origin + destination + a calendar date -> every
     * real generated occurrence (time, price, seats_available) that day -
     * naturally empty on an off day (e.g. no Saturday service) since it's
     * reading real intercity_trips rows, not the route's abstract schedule. */
    function searchIntercityTrips() {
        var resultsBox = document.getElementById('intercity_search_results');
        if (!resultsBox) return;
        var origin = document.getElementById('intercity_search_origin').value;
        var destination = document.getElementById('intercity_search_destination').value;
        var date = document.getElementById('intercity_search_date').value;

        if (!origin || !destination || !date) {
            resultsBox.innerHTML = '<p class="intercity-search__hint">' + jsT('ic_search_fill_all') + '</p>';
            return;
        }

        resultsBox.innerHTML = '<p class="intercity-search__hint">' + jsT('ic_search_loading') + '</p>';
        var selectedRoute = routeOriginDestinations.find(function (r) {
            return r.origin === origin && r.destination === destination;
        });
        var params = new URLSearchParams({ origin: origin, destination: destination, date: date });
        fetch(SAFELINE_API_BASE + '/public/intercity-trips?' + params.toString())
            .then(function (r) { return r.json(); })
            .then(function (result) {
                var trips = (result && result.success && result.data) || [];
                trips.forEach(function (t) { tripsById[t.id] = t; });
                if (trips.length) {
                    resultsBox.innerHTML = trips.map(renderTimeOption).join('');
                } else if (selectedRoute && !selectedRoute.is_available) {
                    // A route exists for this origin/destination but staff
                    // haven't switched it on yet - distinct from any other
                    // empty result below.
                    resultsBox.innerHTML = '<p class="intercity-search__hint">' + jsT('ic_search_coming_soon') + '</p>';
                } else {
                    // Always the same "sold out" phrasing for an empty
                    // result on an active route, whether a trip ran that day
                    // and filled up or none was ever scheduled - the client
                    // just needs to try another date either way.
                    resultsBox.innerHTML = '<p class="intercity-search__hint">' + jsT('ic_search_sold_out') + '</p>';
                }
            })
            .catch(function () {
                resultsBox.innerHTML = '<p class="intercity-search__hint">' + jsT('ic_err_server_unreachable') + '</p>';
            });
    }

    /** One bookable departure time in the search results - data-trip-id +
     * .intercity-book-btn is the exact shape the existing click-delegation
     * handler already looks for (see openModal()'s call site at the bottom
     * of this file), so selecting a time drops straight into the unchanged
     * fare/pickup/payment modal with no further wiring needed. */
    function renderTimeOption(trip) {
        // matched_fare_type (set server-side by IntercityTripController::
        // publicIndex() when both origin+destination were searched) tells
        // us which of the trip's (up to 3) fares actually matches what was
        // searched - a via-leg search needs that fare's own price/departure
        // shown here, not the trip's main route, and the booking modal
        // needs to open with that same fare pre-selected (see openModal()).
        var fareType = trip.matched_fare_type || 'main';
        var fareOptions = fareOptionsFor(trip);
        var fare = fareOptions.find(function (f) { return f.value === fareType; }) || fareOptions[0];

        var departure = new Date(trip.departure_datetime.replace(' ', 'T'));
        if (fareType === 'via_destination' && trip.via_destination_departure_offset_minutes != null) {
            departure = new Date(departure.getTime() + trip.via_destination_departure_offset_minutes * 60000);
        }
        var time = departure.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
        var price = parseFloat(fare.price).toLocaleString();
        var seatsLine = jsT(trip.seats_available === 1 ? 'ic_seats_left_one' : 'ic_seats_left_many', { n: trip.seats_available });
        return '<div class="intercity-time-option" data-trip-id="' + trip.id + '" data-fare-type="' + fare.value + '">' +
            '<span class="intercity-time-option__time">' + time + '</span>' +
            '<span class="intercity-time-option__price">' + price + ' RWF/seat</span>' +
            '<span class="intercity-time-option__seats">' + seatsLine + '</span>' +
            '<button type="button" class="cityride-btn cityride-btn--primary intercity-book-btn">' + jsT('ic_btn_book_seat') + '</button>' +
            '</div>';
    }

    /** Shows the single soonest-departing published Private VIP car in the
     * static (non-sliding) right-hand hero panel - independent of the
     * shared-trip rotation on the left, see renderPrivateHeroPanel()'s own
     * call site. Hidden entirely when no private trip is currently
     * published (trips is already departure-sorted, so [0] is next up). */
    function renderPrivateHeroPanel(privateTrips) {
        var panel = document.getElementById('intercity-private-hero');
        if (!panel) return;
        if (!privateTrips.length) {
            panel.hidden = true;
            panel.innerHTML = '';
            return;
        }
        var trip = privateTrips[0];
        // Not yet booked - a Private VIP car has no departure until the
        // one client who books it says when they need it (see claimSeat()
        // server-side), so there's no "when" to show yet.
        var when = trip.departure_datetime ? formatWhen(new Date(trip.departure_datetime.replace(' ', 'T'))) : null;
        var price = parseFloat(trip.total_price).toLocaleString();

        panel.innerHTML =
            '<span class="sl-hero__private-badge">' + jsT('ic_private_hero_title') + '</span>' +
            '<h3 class="sl-hero__private-route">' + escapeHtml(trip.origin) + ' <i class="fas fa-arrow-right" aria-hidden="true"></i> ' + escapeHtml(trip.destination) + '</h3>' +
            '<p class="sl-hero__private-meta">' + (when ? jsT('ic_departs', { when: when }) : jsT('ic_departs_flexible')) + '</p>' +
            '<p class="sl-hero__private-meta">' + jsT('ic_private_seats_note', { n: trip.total_seats }) + '</p>' +
            '<p class="sl-hero__private-price">' + price + ' RWF <small>' + jsT('ic_per_car_suffix') + '</small></p>' +
            '<div class="sl-hero__private-actions">' +
            (trip.photos && trip.photos.length
                ? '<button type="button" class="cityride-btn cityride-btn--border intercity-view-car-btn" data-trip-id="' + trip.id + '">' + jsT('ic_btn_view_car') + '</button>'
                : '') +
            '<button type="button" class="cityride-btn cityride-btn--primary intercity-book-btn" data-trip-id="' + trip.id + '">' + jsT('ic_private_hero_cta') + '</button>' +
            '</div>';
        panel.hidden = false;
    }

    /** A booking can't claim more seats than this in one go, even when more are available (mirrors MAX_SEATS_PER_BOOKING server-side - the server still re-checks this, this is just so the picker doesn't offer more than it can accept). */
    var MAX_SEATS_PER_BOOKING = 8;

    /** True while a pay-now charge is awaiting the guest's approval - the
     * modal is locked (no manual close, form disabled) so it isn't lost
     * mid-payment; watchPendingPayment() clears it once the charge
     * resolves one way or the other. */
    var paymentLocked = false;

    function setFormLocked(locked) {
        document.querySelectorAll('#intercity-booking-form input, #intercity-booking-form select, #intercity-booking-form button')
            .forEach(function (el) { el.disabled = locked; });
    }

    /** The passenger types the seat count directly (no dropdown) - this
     * reads it back clamped to a valid 1..max range, so a stray value
     * (blank, 0, way too many) never breaks the total display or slips
     * through to submit. Returns the clamped number and writes it back
     * into the field so what's displayed always matches what's used. */
    function clampedSeatCount() {
        var field = document.getElementById('intercity_seat_count');
        var max = parseInt(field.max, 10) || MAX_SEATS_PER_BOOKING;
        var raw = parseInt(field.value, 10);
        if (!raw || raw < 1) raw = 1;
        if (raw > max) raw = max;
        return raw;
    }

    /** The (up to 3) fares sellable on a trip - the main origin-to-destination
     * fare, plus the optional via-stop ones (see migration 0057). Seats are
     * shared across all of them; only origin/destination/price/departure differ. */
    function fareOptionsFor(trip) {
        var options = [{ value: 'main', origin: trip.origin, destination: trip.destination, price: trip.price_per_seat }];
        if (trip.trip_type !== 'private_vip' && trip.via_city) {
            if (trip.origin_via_price_per_seat != null) {
                options.push({ value: 'origin_via', origin: trip.origin, destination: trip.via_city, price: trip.origin_via_price_per_seat });
            }
            if (trip.via_destination_price_per_seat != null) {
                options.push({ value: 'via_destination', origin: trip.via_city, destination: trip.destination, price: trip.via_destination_price_per_seat });
            }
        }
        return options;
    }

    function selectedFare(trip) {
        var options = fareOptionsFor(trip);
        var field = document.getElementById('intercity_fare_type');
        var chosen = options.find(function (f) { return f.value === field.value; });
        return chosen || options[0];
    }

    /** Both routes shown side by side as tappable pills instead of hidden
     * inside a <select> the guest has to open first - picking one sets the
     * (still-present, just visually hidden) select's value and fires its
     * 'change' event, so price/dropoff auto-fill through the exact same
     * path a native <select> change already does (see the delegated
     * 'change' listener below). */
    function renderFarePills(fareOptions, activeValue) {
        var container = document.getElementById('intercity_fare_pills');
        container.innerHTML = fareOptions.map(function (f) {
            return '<button type="button" class="fare-toggle__pill' + (f.value === activeValue ? ' is-active' : '') +
                '" data-fare-value="' + f.value + '">' +
                '<span class="fare-toggle__route">' + escapeHtml(f.origin) + ' → ' + escapeHtml(f.destination) + '</span>' +
                '<span class="fare-toggle__price">' + parseFloat(f.price).toLocaleString() + ' RWF/seat</span>' +
                '</button>';
        }).join('');
    }

    /** A via_destination fare boards at the trip's own via_stop_location
     * (see migration 0058), not a choice from the pickup-point list - that
     * list is for the trip's own origin, a different city entirely. Swaps
     * the picker for a plain info line, and is re-run whenever the chosen
     * fare changes, not just once when the modal opens. */
    function toggleFarePickupUI(trip, fare) {
        var pickupPoints = trip.pickup_locations || [];
        var isViaDestination = fare.value === 'via_destination';
        document.getElementById('intercity_pickup_row').hidden = isViaDestination || pickupPoints.length === 0;
        document.getElementById('intercity_pickup_point').required = !isViaDestination && pickupPoints.length > 0;
        document.getElementById('intercity_via_pickup_row').hidden = !isViaDestination;
        if (isViaDestination) {
            document.getElementById('intercity_via_pickup_text').textContent = trip.via_stop_location || '';
        }
    }

    function updateIntercityTotal() {
        var trip = tripsById[parseInt(document.getElementById('intercity_trip_id').value, 10)];
        if (!trip) return;

        // Private VIP has no per-seat purchase - one flat price for the
        // whole car, so there's nothing to multiply by a seat count.
        if (trip.trip_type === 'private_vip') {
            var total = parseFloat(trip.total_price);
            document.getElementById('intercity_price_amount').textContent = total.toLocaleString() + ' RWF';
            document.getElementById('intercity_total_label').textContent = jsT('ic_total_whole_car');
            document.getElementById('intercity_total_amount').textContent = total.toLocaleString() + ' RWF';
            document.getElementById('intercity_seat_count_error').hidden = true;
            return;
        }

        var fare = selectedFare(trip);
        document.getElementById('intercity-modal-subtitle').textContent = jsT('ic_modal_subtitle', {
            origin: fare.origin, destination: fare.destination,
            when: trip.departure_datetime ? formatWhen(new Date(trip.departure_datetime.replace(' ', 'T'))) : jsT('ic_departs_flexible'),
        });
        // via_stop_location (see migration 0058) is the specific address at
        // the via stop - falls back to the plain city name only if staff
        // somehow left it blank on an older trip.
        document.getElementById('intercity_dropoff_text').textContent = fare.destination === trip.destination ? trip.dropoff_location : (trip.via_stop_location || fare.destination);

        // A via_destination fare boards at that same via_stop_location, not
        // a choice from the trip's own pickup-point list (a different
        // city's points) - see toggleFarePickupUI().
        toggleFarePickupUI(trip, fare);

        var seats = clampedSeatCount();
        var perSeat = parseFloat(fare.price);
        document.getElementById('intercity_price_amount').textContent = perSeat.toLocaleString() + ' RWF';

        document.getElementById('intercity_total_label').textContent = seats === 1 ? jsT('ic_total') : jsT('ic_total_n_seats', { n: seats });
        document.getElementById('intercity_total_amount').textContent = (perSeat * seats).toLocaleString() + ' RWF';

        var max = parseInt(document.getElementById('intercity_seat_count').max, 10) || MAX_SEATS_PER_BOOKING;
        var errorEl = document.getElementById('intercity_seat_count_error');
        var typedValue = parseInt(document.getElementById('intercity_seat_count').value, 10);
        if (typedValue && typedValue > max) {
            errorEl.textContent = jsT('ic_only_n_seats_available', { max: max });
            errorEl.hidden = false;
        } else {
            errorEl.hidden = true;
        }
    }

    function openModal(tripId, preferredFareType) {
        var trip = tripsById[tripId];
        if (!trip) return;
        var when = trip.departure_datetime ? formatWhen(new Date(trip.departure_datetime.replace(' ', 'T'))) : jsT('ic_departs_flexible');

        document.getElementById('intercity-booking-form').reset();
        document.getElementById('intercity_phone_error').hidden = true;
        document.getElementById('intercity_payment_phone_error').hidden = true;
        document.getElementById('intercity_seat_count_error').hidden = true;
        document.getElementById('intercity_private_pickup_error').hidden = true;
        document.getElementById('intercity_private_departure_error').hidden = true;
        // The form reset above clears the payment phone field, so its
        // network picker reverts to its MTN default here too.
        selectNetwork('intercity_payment_phone_network', 'mtn');
        document.getElementById('intercity_trip_id').value = tripId;
        document.getElementById('intercity_dropoff_text').textContent = trip.dropoff_location;
        document.getElementById('intercity-modal-subtitle').textContent = jsT('ic_modal_subtitle', { origin: trip.origin, destination: trip.destination, when: when });
        var isPrivate = trip.trip_type === 'private_vip';
        document.getElementById('intercity-modal-title').textContent = jsT(isPrivate ? 'ic_modal_title_book_private' : 'ic_modal_title_book');
        document.getElementById('intercity_continue_btn').textContent = jsT('ic_btn_continue');
        document.getElementById('intercity_pay_btn').textContent = jsT('ic_modal_submit_book');
        showDetailsStep();

        // No seat picker for Private VIP - the whole car is the booking,
        // not a chosen number of its seats (see claimSeat() server-side).
        // The seat count is still shown, just as information rather than a
        // choice, so the guest knows what they're getting for the price.
        document.getElementById('intercity_seat_count_row').hidden = isPrivate;
        var seatsNote = document.getElementById('intercity_private_seats_note');
        seatsNote.hidden = !isPrivate;
        if (isPrivate) seatsNote.textContent = jsT('ic_private_seats_note', { n: trip.total_seats });
        var maxSeats = Math.max(1, Math.min(trip.seats_available, MAX_SEATS_PER_BOOKING));
        var seatField = document.getElementById('intercity_seat_count');
        seatField.max = maxSeats;
        seatField.value = '1';

        // Via-stop fares (see migration 0057) - a trip sells its main
        // origin-to-destination fare, optionally alongside one or two more
        // pivoting on one intermediate stop. Only shown when there's
        // actually a choice to make.
        var fareOptions = fareOptionsFor(trip);
        var fareSelect = document.getElementById('intercity_fare_type');
        fareSelect.innerHTML = fareOptions.map(function (f) {
            return '<option value="' + f.value + '">' + escapeHtml(f.origin) + ' → ' + escapeHtml(f.destination) +
                ' - ' + parseFloat(f.price).toLocaleString() + ' RWF/seat</option>';
        }).join('');
        document.getElementById('intercity_fare_row').hidden = isPrivate || fareOptions.length < 2;
        // Arrived here from a direct via-leg search result (see
        // renderTimeOption()) - pre-select that fare instead of always
        // defaulting to the trip's main route.
        var initialFare = preferredFareType && fareOptions.some(function (f) { return f.value === preferredFareType; })
            ? preferredFareType
            : fareOptions[0].value;
        fareSelect.value = initialFare;
        renderFarePills(fareOptions, initialFare);

        updateIntercityTotal();

        // required/hidden for this (and intercity_via_pickup_row) are set by
        // toggleFarePickupUI(), called from updateIntercityTotal() above -
        // whether a pickup point is even relevant depends on which fare is
        // selected, not just whether the trip has any pickup points at all.
        var pickupPoints = trip.pickup_locations || [];
        var pickupSelect = document.getElementById('intercity_pickup_point');
        pickupSelect.innerHTML = pickupPoints.map(function (p) {
            return '<option value="' + p.id + '">' + escapeHtml(p.location) + '</option>';
        }).join('');

        // Private VIP has no pickup point list at all - the guest types
        // their own pickup address and the date/time they need the car
        // instead of picking from a fixed schedule (see claimSeat()
        // server-side, which fills the trip's departure_datetime in from
        // whatever's typed here, since this is the trip's only booking).
        document.getElementById('intercity_private_pickup_row').hidden = !isPrivate;
        document.getElementById('intercity_private_pickup_text').required = isPrivate;
        document.getElementById('intercity_private_departure_row').hidden = !isPrivate;
        var departureField = document.getElementById('intercity_private_departure');
        departureField.required = isPrivate;
        if (isPrivate) {
            // At least an hour out, so there's time to actually dispatch
            // the car - same spirit as the min a guest could reasonably
            // expect, nothing the backend itself enforces beyond "future".
            var minDeparture = new Date(Date.now() + 60 * 60000);
            var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
            // A datetime-local input's min/value are the browser's local
            // wall-clock time with no timezone - toISOString() would give
            // UTC and silently shift the floor by Kigali's +2h offset.
            departureField.min = minDeparture.getFullYear() + '-' + pad2(minDeparture.getMonth() + 1) + '-' + pad2(minDeparture.getDate()) +
                'T' + pad2(minDeparture.getHours()) + ':' + pad2(minDeparture.getMinutes());
        }

        hideBanner();
        document.getElementById('intercity-modal').classList.add('active');
    }

    function closeModal() {
        document.getElementById('intercity-modal').classList.remove('active');
    }

    var galleryPhotos = [];
    var galleryIndex = 0;

    function renderGalleryImage() {
        document.getElementById('intercity-photo-gallery-img').src = galleryPhotos[galleryIndex].url;
        document.querySelectorAll('#intercity-photo-gallery-dots .photo-gallery__dot').forEach(function (dot, i) {
            dot.classList.toggle('is-active', i === galleryIndex);
        });
    }

    function openPhotoGallery(tripId) {
        var trip = tripsById[tripId];
        if (!trip || !trip.photos || !trip.photos.length) return;
        galleryPhotos = trip.photos;
        galleryIndex = 0;

        var dotsBox = document.getElementById('intercity-photo-gallery-dots');
        dotsBox.innerHTML = galleryPhotos.map(function (_, i) {
            return '<button type="button" class="photo-gallery__dot" data-gallery-dot="' + i + '"></button>';
        }).join('');
        dotsBox.hidden = galleryPhotos.length < 2;
        document.querySelectorAll('#intercity-photo-gallery .photo-gallery__arrow').forEach(function (arrow) {
            arrow.hidden = galleryPhotos.length < 2;
        });

        renderGalleryImage();
        document.getElementById('intercity-photo-gallery').hidden = false;
    }

    function closePhotoGallery() {
        document.getElementById('intercity-photo-gallery').hidden = true;
    }

    function stepGallery(step) {
        galleryIndex = (galleryIndex + step + galleryPhotos.length) % galleryPhotos.length;
        renderGalleryImage();
    }

    /** Booking has two steps: who's riding (name/contact phone/seats), then
     * who's paying (a phone number that gets the MoMo/Airtel prompt - often
     * the same number, but not always, e.g. someone booking on a guest's
     * behalf while the guest pays themselves). Nothing is submitted to the
     * backend until the payment step itself is confirmed. */
    function showPaymentStep() {
        document.getElementById('intercity_step_details').hidden = true;
        document.getElementById('intercity_step_payment').hidden = false;
        document.getElementById('intercity-modal-title').textContent = jsT('ic_payment_step_title');
        // Prefilled with the contact number as a convenience - most of the
        // time it's the same phone, but it stays fully editable. The
        // network picker itself only lives on this step (the contact field
        // isn't charged, so it never needed one) and keeps its own MTN
        // default regardless of what was typed for the contact number.
        var paymentField = document.getElementById('intercity_payment_phone_number');
        if (paymentField.value === '') {
            paymentField.value = document.getElementById('intercity_phone_number').value.trim();
        }
        paymentField.focus();
    }

    function showDetailsStep() {
        document.getElementById('intercity_step_payment').hidden = true;
        document.getElementById('intercity_step_details').hidden = false;
        document.getElementById('intercity-modal-title').textContent = jsT('ic_modal_title_book');
    }

    /** Success confirmation shown after the modal has already closed - unlike
     * showBanner() (inline, inside the still-open form), this floats over
     * the page so it's visible once the visitor is back looking at the
     * trip list. Auto-dismisses; also removable by re-triggering itself
     * (a second booking in quick succession replaces rather than stacks). */
    function showToast(title, text, persist) {
        var existing = document.querySelector('.intercity-toast');
        if (existing) existing.remove();

        var toast = document.createElement('div');
        toast.className = 'intercity-toast';
        toast.innerHTML =
            '<span class="intercity-toast__icon" aria-hidden="true"></span>' +
            '<span class="intercity-toast__body">' +
            '<span class="intercity-toast__title"></span>' +
            '<p class="intercity-toast__text"></p>' +
            '</span>';
        updateToast(toast, title, text);
        document.body.appendChild(toast);

        requestAnimationFrame(function () { toast.classList.add('is-visible'); });
        // persist: used while a payment status poll is still running - the
        // toast stays up until the poll itself calls dismissToast(), rather
        // than vanishing after 4s while the rider is still mid-approval.
        if (!persist) dismissToast(toast, 4000);
        return toast;
    }

    function updateToast(toast, title, text) {
        toast.querySelector('.intercity-toast__title').textContent = title;
        toast.querySelector('.intercity-toast__text').textContent = text;
    }

    function dismissToast(toast, delay) {
        setTimeout(function () {
            toast.classList.remove('is-visible');
            setTimeout(function () { toast.remove(); }, 300);
        }, delay || 0);
    }

    /**
     * A pay-now booking returns 202 with the MoMo/Airtel prompt still open
     * on the guest's phone - nothing is booked yet. The card stays open and
     * locked (no manual close, form disabled) showing a waiting state
     * inline, and polls the public status endpoint (itself throttled
     * server-side, see settleIfPaid()) until the charge resolves. Once it
     * actually settles to paid, the card closes itself and the normal
     * "booked" toast takes over - the guest never has to tap anything to
     * dismiss it. A failure unlocks the card instead of closing it, so they
     * can see why and try again without resubmitting the whole form.
     */
    function watchPendingPayment(code, seatCount, deadlineAtIso) {
        paymentLocked = true;
        setFormLocked(true);
        showBanner(
            'pending',
            jsT('ic_status_waiting_title'),
            jsT(seatCount === 1 ? 'ic_status_waiting_text_one' : 'ic_status_waiting_text_many', { n: seatCount })
        );

        // A grace window past the hold's own deadline, so a reply that
        // lands right at the edge is still caught instead of the UI giving
        // up a moment too early.
        //
        // payment_deadline_at is computed server-side from PHP's time(),
        // which the API now pins to Africa/Kigali (see safeLine-api's
        // index.php date_default_timezone_set) - so this string is already
        // Kigali-local, same as departure_datetime elsewhere in this file.
        // Parsing it as "T..." with no "Z" reads it as the browser's local
        // time, which is correct for a Rwanda visitor. (Before that backend
        // fix this field was true UTC and needed a "Z" here to parse
        // correctly - that's no longer the case.)
        var giveUpAt = deadlineAtIso
            ? new Date(deadlineAtIso.replace(' ', 'T')).getTime() + 20000
            : Date.now() + 5 * 60000 + 20000;

        // If the MoMo prompt never actually reached the phone (missed push,
        // poor signal), the guest has no way to approve it at all - after
        // 30s, tell them they can pull it up manually instead of only ever
        // saying "wait".
        var shownAt = Date.now();
        var ussdHintShown = false;

        function unlock() {
            paymentLocked = false;
            setFormLocked(false);
        }

        function tick() {
            fetch(SAFELINE_API_BASE + '/public/intercity-bookings/' + code + '/status')
                .then(function (r) { return r.json(); })
                .then(function (res) {
                    var booking = res && res.success ? res.data : null;
                    if (!booking) {
                        // The endpoint itself failed (seen in production: a
                        // migration missing on the server made this 500 on
                        // every call, so the card sat on "waiting" forever
                        // with no visible error even after the booking had
                        // actually been paid via the gateway callback).
                        // Logged so a repeat is diagnosable from the console,
                        // and still subject to the same give-up deadline
                        // below rather than retrying silently forever.
                        console.error('intercity status check failed:', res && res.message);
                    } else if (booking.status === 'paid') {
                        unlock();
                        closeModal();
                        showToast(jsT('ic_toast_booked_title_' + (seatCount === 1 ? 'one' : 'many'), { n: seatCount }), jsT('ic_toast_booked_text', { code: code }));
                        loadTrips(0);
                        return;
                    } else if (booking.status !== 'pending_payment') {
                        // expired, failed, or cancelled - the hold is gone either way.
                        // failure_reason is the gateway's own stated reason
                        // (e.g. "Insufficient balance") when settleIfPaid()
                        // captured one - falls back to the generic text when
                        // it's an expiry/cancellation with no gateway reason.
                        unlock();
                        showBanner('error', jsT('ic_status_failed_title'), booking.failure_reason || jsT('ic_status_failed_text'));
                        loadTrips(0);
                        return;
                    }
                    if (Date.now() > giveUpAt) {
                        // Whether still genuinely pending at the gateway, or
                        // the status check itself keeps failing, don't leave
                        // the guest stuck on a locked card forever - unlock
                        // it and point them at the SMS / booking code instead
                        // of polling indefinitely.
                        unlock();
                        showBanner('pending', jsT('ic_status_waiting_title'), jsT('ic_status_timeout_text', { code: code }));
                        return;
                    }
                    if (!ussdHintShown && Date.now() - shownAt > 30000) {
                        ussdHintShown = true;
                        showBanner('pending', jsT('ic_status_waiting_title'), jsT('ic_status_ussd_hint'));
                    }
                    setTimeout(tick, 6000);
                })
                .catch(function (e) {
                    console.error('intercity status check network error:', e);
                    if (Date.now() > giveUpAt) {
                        unlock();
                        showBanner('pending', jsT('ic_status_waiting_title'), jsT('ic_status_timeout_text', { code: code }));
                        return;
                    }
                    if (!ussdHintShown && Date.now() - shownAt > 30000) {
                        ussdHintShown = true;
                        showBanner('pending', jsT('ic_status_waiting_title'), jsT('ic_status_ussd_hint'));
                    }
                    setTimeout(tick, 6000);
                });
        }

        setTimeout(tick, 6000);
    }

    function showBanner(kind, title, text) {
        var banner = document.getElementById('intercity-banner');
        banner.className = 'form-banner is-' + kind;
        banner.hidden = false;
        banner.querySelector('.form-banner__title').textContent = title;
        banner.querySelector('.form-banner__text').textContent = text;
        // Not dismissible while actually locked - closing it would just
        // reopen on the next poll tick anyway, and hiding it mid-approval
        // only invites the guest to think nothing is happening.
        banner.querySelector('.form-banner__close').hidden = kind === 'pending';
    }

    function hideBanner() {
        document.getElementById('intercity-banner').hidden = true;
    }

    document.addEventListener('click', function (e) {
        var bookBtn = e.target.closest('.intercity-book-btn');
        if (bookBtn) {
            var card = bookBtn.closest('[data-trip-id]');
            openModal(parseInt(card.dataset.tripId, 10), card.dataset.fareType);
        }
        var viewCarBtn = e.target.closest('.intercity-view-car-btn');
        if (viewCarBtn) {
            var viewCard = viewCarBtn.closest('[data-trip-id]');
            openPhotoGallery(parseInt(viewCard.dataset.tripId, 10));
        }
        if (e.target.closest('[data-gallery-close]')) {
            closePhotoGallery();
        }
        var galleryStepBtn = e.target.closest('[data-gallery-step]');
        if (galleryStepBtn) {
            stepGallery(parseInt(galleryStepBtn.dataset.galleryStep, 10));
        }
        var galleryDotBtn = e.target.closest('[data-gallery-dot]');
        if (galleryDotBtn) {
            galleryIndex = parseInt(galleryDotBtn.dataset.galleryDot, 10);
            renderGalleryImage();
        }
        if (e.target.closest('[data-intercity-close]') || e.target.closest('.form-banner__close')) {
            if (e.target.closest('.form-banner__close')) {
                hideBanner();
            } else if (!paymentLocked) {
                closeModal();
            }
        }
        if (e.target.closest('#intercity_continue_btn')) {
            hideBanner();
            var nameField = document.getElementById('intercity_guest_name');
            var contactField = document.getElementById('intercity_phone_number');
            var contactOk = validatePhoneField('intercity_phone_number', 'intercity_phone_error', true);
            if (!nameField.value.trim()) {
                nameField.focus();
                return;
            }
            if (!contactOk) {
                contactField.focus();
                return;
            }
            var trip = tripsById[parseInt(document.getElementById('intercity_trip_id').value, 10)];
            if (trip && trip.trip_type === 'private_vip') {
                var pickupField = document.getElementById('intercity_private_pickup_text');
                var pickupError = document.getElementById('intercity_private_pickup_error');
                pickupError.hidden = !!pickupField.value.trim();
                if (!pickupField.value.trim()) {
                    pickupField.focus();
                    return;
                }
                var departureField = document.getElementById('intercity_private_departure');
                var departureError = document.getElementById('intercity_private_departure_error');
                var departureOk = departureField.value && new Date(departureField.value).getTime() > Date.now();
                departureError.hidden = departureOk;
                if (!departureOk) {
                    departureField.focus();
                    return;
                }
            }
            showPaymentStep();
        }
        if (e.target.closest('#intercity_back_btn')) {
            hideBanner();
            showDetailsStep();
        }

        // The client picks MTN or Airtel up front, before typing their
        // number - ITECPAY detects the operator from the phone prefix
        // itself (see ItecPayGateway::operatorFor() server-side), so the
        // picked network is what the typed digits are then checked
        // against, not a hint computed from them.
        var pill = e.target.closest('.network-toggle__pill');
        if (pill) {
            var toggle = pill.closest('.network-toggle');
            var network = pill.dataset.network;
            selectNetwork(toggle.id, network);
            var fieldEl = toggle.parentElement.querySelector('.phone-input-group__field');
            if (fieldEl) {
                var fieldCfg = PHONE_FIELDS[fieldEl.id];
                if (fieldCfg) validatePhoneField(fieldEl.id, fieldCfg.error, false, network);
            }
        }
    });

    // validatePhoneField/selectNetwork/selectedNetwork: shared with
    // home-car-rental.js, defined once in safeline-phone-validation.js
    // (loaded on every page ahead of this file).

    // Live validation as the user types/leaves either phone field, same as
    // the app login screen's AutovalidateMode.onUserInteraction - errors
    // show up immediately instead of waiting for submit. Only the payment
    // field has a network picker (hint) - it's the only one that's
    // actually charged, so it's the only one checked against a network.
    var PHONE_FIELDS = {
        intercity_phone_number: { error: 'intercity_phone_error' },
        intercity_payment_phone_number: { error: 'intercity_payment_phone_error', hint: 'intercity_payment_phone_network' },
    };
    document.addEventListener('input', function (e) {
        var cfg = PHONE_FIELDS[e.target.id];
        if (!cfg) return;
        e.target.value = e.target.value.replace(/[^0-9]/g, '').slice(0, 9);
        validatePhoneField(e.target.id, cfg.error, false, cfg.hint ? selectedNetwork(cfg.hint) : undefined);
    });
    document.addEventListener('blur', function (e) {
        var cfg = PHONE_FIELDS[e.target.id];
        if (!cfg) return;
        validatePhoneField(e.target.id, cfg.error, true, cfg.hint ? selectedNetwork(cfg.hint) : undefined);
    }, true);

    document.addEventListener('input', function (e) {
        if (e.target.id !== 'intercity_seat_count') return;
        updateIntercityTotal();
    });

    document.addEventListener('change', function (e) {
        if (e.target.id !== 'intercity_fare_type') return;
        updateIntercityTotal();
    });

    document.addEventListener('change', function (e) {
        if (e.target.id !== 'intercity_search_origin') return;
        updateDestinationOptions();
    });

    document.addEventListener('click', function (e) {
        if (e.target.closest('#intercity_search_btn')) searchIntercityTrips();
    });

    document.addEventListener('click', function (e) {
        var pill = e.target.closest('.fare-toggle__pill');
        if (!pill) return;
        var container = pill.parentElement;
        Array.prototype.forEach.call(container.querySelectorAll('.fare-toggle__pill'), function (p) {
            p.classList.toggle('is-active', p === pill);
        });
        var fareSelect = document.getElementById('intercity_fare_type');
        fareSelect.value = pill.getAttribute('data-fare-value');
        fareSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });

    document.addEventListener('submit', function (e) {
        if (e.target.id !== 'intercity-booking-form') return;
        e.preventDefault();
        hideBanner();

        var paymentField = document.getElementById('intercity_payment_phone_number');
        var localPaymentPhone = paymentField.value.trim();
        if (!validatePhoneField('intercity_payment_phone_number', 'intercity_payment_phone_error', true, selectedNetwork('intercity_payment_phone_network'))) {
            paymentField.focus();
            return;
        }

        var submitBtn = document.getElementById('intercity_pay_btn');
        submitBtn.disabled = true;

        var tripId = parseInt(document.getElementById('intercity_trip_id').value, 10);
        var submittedFareType = document.getElementById('intercity_fare_row').hidden ? 'main' : document.getElementById('intercity_fare_type').value;
        // A via_destination fare boards at via_stop_location, not a chosen
        // pickup point - never sent even if a stale value lingers in the
        // (hidden) select from an earlier fare selection.
        var pickupPointId = (submittedFareType !== 'via_destination' && document.getElementById('intercity_pickup_point').value)
            ? parseInt(document.getElementById('intercity_pickup_point').value, 10)
            : null;
        var guestName = document.getElementById('intercity_guest_name').value.trim();
        var phoneNumber = '+250' + document.getElementById('intercity_phone_number').value.trim();
        var paymentPhoneNumber = '+250' + localPaymentPhone;
        var seatCount = clampedSeatCount();
        var bookedTripForSubmit = tripsById[tripId];
        var isPrivateSubmit = bookedTripForSubmit && bookedTripForSubmit.trip_type === 'private_vip';

        var endpoint = SAFELINE_API_BASE + '/intercity-bookings';
        // language: the backend otherwise falls back to the browser/OS Accept-Language
        // header, which doesn't reflect this site's own language switch.
        var body = {
            trip_id: tripId, fare_type: submittedFareType,
            pickup_point_id: pickupPointId, guest_name: guestName, phone_number: phoneNumber,
            payment_phone_number: paymentPhoneNumber, seat_count: seatCount, language: SAFELINE_LANG,
        };
        // Private VIP has no fixed pickup list or schedule - the guest's
        // own typed address and chosen date/time become the trip's actual
        // pickup and departure_datetime once this (its only) booking lands
        // (see claimSeat() server-side).
        if (isPrivateSubmit) {
            body.pickup_location_text = document.getElementById('intercity_private_pickup_text').value.trim();
            var departureValue = document.getElementById('intercity_private_departure').value;
            body.departure_datetime = departureValue ? departureValue.replace('T', ' ') + ':00' : null;
        }

        fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        })
            .then(function (r) { return r.json().then(function (data) { return { ok: r.ok, status: r.status, data: data }; }); })
            .then(function (res) {
                submitBtn.disabled = false;
                if (!res.ok || !res.data.success) {
                    // A known error carries a stable 'code' (see Response::error's
                    // 'code' extra in IntercityBookingController) that maps to a
                    // real translated message; anything without one (an
                    // unexpected 500, etc.) falls back to the generic text, since
                    // the backend's own raw message is never translated.
                    console.error('intercity booking failed:', res.status, res.data);
                    var code = res.data && res.data.code;
                    var errTitle = jsT('ic_err_booking_title');
                    var errText = code && SAFELINE_I18N['ic_err_code_' + code]
                        ? jsT('ic_err_code_' + code, res.data)
                        : jsT('ic_err_please_try_again');
                    showBanner('error', errTitle, errText);
                    return;
                }

                if (res.status === 202) {
                    // Gateway-pending: the prompt is on the guest's phone right
                    // now, nothing is booked yet - this is the common case,
                    // since both MTN and Airtel return PENDING rather than
                    // settling synchronously. Card stays open, locked, until
                    // watchPendingPayment() itself closes it on actual payment.
                    watchPendingPayment(res.data.data.booking_code, res.data.data.seat_count || 1, res.data.data.payment_deadline_at);
                    loadTrips(0);
                    return;
                }

                // Every other success case is already final - closes the
                // modal and confirms via a toast instead of leaving the form
                // sitting open with an inline banner.
                closeModal();
                var bookedTrip = tripsById[tripId];
                var bookedSeats = res.data.data.seat_count || 1;
                var toastTitle = bookedTrip && bookedTrip.trip_type === 'private_vip'
                    ? jsT('ic_toast_booked_title_private')
                    : jsT(bookedSeats === 1 ? 'ic_toast_booked_title_one' : 'ic_toast_booked_title_many', { n: bookedSeats });
                showToast(toastTitle, jsT('ic_toast_booked_text', { code: res.data.data.booking_code }));
                loadTrips(0);
            })
            .catch(function (e) {
                submitBtn.disabled = false;
                console.error('intercity booking network error:', e);
                showBanner('error', jsT('ic_err_went_wrong_title'), jsT('ic_err_server_unreachable'));
            });
    });

    document.addEventListener('DOMContentLoaded', function () {
        loadTrips(0);
        loadRouteOptions();
    });
})();
