-- 39: Extra demo content so the customer home looks full (like the SC reference), without any real data.
-- Adds finished projects with local photos (drives the hero carousel, "Recent projects", and the live
-- portal stats), a few more services, and cover photos for the showcase/news so cards are not blank.
-- Khmer string literals below are sent as NVARCHAR binds by scripts/migrate.js (same as migrations 34/37).
-- Photos are the bundled files in public/equipment, served at /equipment/*.jpg.

-- (1) Finished projects (COMPLETED) — portfolio shown to visitors, and the source of the hero slides.
INSERT INTO projects (code, name, name_km, location, province, road_length_km, budget, currency, start_date, actual_end_date, status, progress, planned_progress, photo_url, description)
VALUES ('NR9-UPG', 'National Road 9 — 12.5 km upgrade', 'ផ្លូវជាតិលេខ ៩ — លើកកម្ពស់ ១២.៥ គីឡូម៉ែត្រ', 'ស្រុកបាធាយ', 'កំពង់ចាម', 12.5, 1850000, 'USD', DATE '2024-08-01', DATE '2025-05-20', 'COMPLETED', 100, 100, '/equipment/roadwork.jpg', 'Full-depth reconstruction with new drainage and an asphalt overlay across 12.5 km of national road.');
INSERT INTO projects (code, name, name_km, location, province, road_length_km, budget, currency, start_date, actual_end_date, status, progress, planned_progress, photo_url, description)
VALUES ('FAC-YRD', 'Factory access road & yard', 'ផ្លូវចូលរោងចក្រ និងទីលាន', 'សង្កាត់ចោមចៅ', 'ភ្នំពេញ', 3.0, 420000, 'USD', DATE '2025-02-10', DATE '2025-08-12', 'COMPLETED', 100, 100, '/equipment/excavator.jpg', 'Concrete access road and a hard-stand yard for heavy trucks at an industrial site.');
INSERT INTO projects (code, name, name_km, location, province, road_length_km, budget, currency, start_date, actual_end_date, status, progress, planned_progress, photo_url, description)
VALUES ('RUR-SPU', 'Rural road construction', 'សាងសង់ផ្លូវជនបទ', 'ស្រុកគងពិសី', 'កំពង់ស្ពឺ', 5.0, 240000, 'USD', DATE '2025-03-05', DATE '2025-09-01', 'COMPLETED', 100, 100, '/equipment/roller.jpg', 'Laterite rural road with compacted sub-base linking three villages to the main road.');
INSERT INTO projects (code, name, name_km, location, province, road_length_km, budget, currency, start_date, actual_end_date, status, progress, planned_progress, photo_url, description)
VALUES ('SR-ASP', 'Siem Reap city asphalt road', 'ផ្លូវកៅស៊ូក្រុងសៀមរាប', 'ក្រុងសៀមរាប', 'សៀមរាប', 9.8, 1250000, 'USD', DATE '2024-11-20', DATE '2025-07-15', 'COMPLETED', 100, 100, '/equipment/paver.jpg', 'Urban asphalt road with footpaths, line marking and street drainage in the city centre.');
INSERT INTO projects (code, name, name_km, location, province, road_length_km, budget, currency, start_date, actual_end_date, status, progress, planned_progress, photo_url, description)
VALUES ('KDL-V8', 'Kandal village road 8', 'ផ្លូវលំស្រុក ៨ កណ្ដាល', 'ស្រុកកៀនស្វាយ', 'កណ្ដាល', 6.4, 360000, 'USD', DATE '2025-04-15', DATE '2025-11-20', 'COMPLETED', 100, 100, '/equipment/grader.jpg', 'Double bituminous surface treatment road with box culverts across 6.4 km.');
INSERT INTO projects (code, name, name_km, location, province, road_length_km, budget, currency, start_date, actual_end_date, status, progress, planned_progress, photo_url, description)
VALUES ('BTB-RING', 'Battambang ring road', 'ផ្លូវក្រវាត់ក្រុងបាត់ដំបង', 'ក្រុងបាត់ដំបង', 'បាត់ដំបង', 11.2, 1480000, 'USD', DATE '2024-09-10', DATE '2025-10-05', 'COMPLETED', 100, 100, '/equipment/dumptruck.jpg', 'A new ring road easing city traffic, built with asphalt pavement and roundabouts.');

-- One active project too, so "active" stats and the office side are not all-finished.
INSERT INTO projects (code, name, name_km, location, province, road_length_km, budget, currency, start_date, expected_end_date, status, progress, planned_progress, photo_url, description)
VALUES ('NR3-SEC2', 'National Road 3 — section 2', 'ផ្លូវជាតិលេខ ៣ — ដំណាក់កាលទី ២', 'ស្រុកសំរោងទង', 'តាកែវ', 14.0, 2100000, 'USD', DATE '2025-06-01', DATE '2026-06-30', 'ACTIVE', 55, 60, '/equipment/loader.jpg', 'Ongoing widening and asphalt overlay of 14 km, with new bridges and drainage.');

-- (2) A few more services so the "Our services" grid is full (keeps the three seeded in migration 34).
INSERT INTO portal_services (name_en, name_km, desc_en, desc_km, image_url, unit_en, unit_km, price_from, price_to, sort_order)
VALUES ('Material transport', 'ដឹកជញ្ជូនសម្ភារៈ', 'Dump trucks and trailers for soil, aggregate, asphalt and equipment.', 'ឡានដឹក និងរ៉ឺម៉ក សម្រាប់ដី ក្រួស កៅស៊ូ និងគ្រឿងចក្រ។', '/equipment/dumptruck.jpg', 'per trip', 'ក្នុងមួយដំណើរ', 40, 180, 4);
INSERT INTO portal_services (name_en, name_km, desc_en, desc_km, image_url, unit_en, unit_km, price_from, price_to, sort_order)
VALUES ('Survey & engineering', 'ស្ទង់ដី និងបច្ចេកទេស', 'Topographic survey, setting-out and road design by our engineers.', 'ស្ទង់ទីតាំង កំណត់ខ្សែបន្ទាត់ និងរចនាផ្លូវ ដោយវិស្វករយើង។', '/equipment/grader.jpg', 'per project', 'ក្នុងមួយគម្រោង', 500, 5000, 5);
INSERT INTO portal_services (name_en, name_km, desc_en, desc_km, image_url, unit_en, unit_km, price_from, price_to, sort_order)
VALUES ('Maintenance & repair', 'ថែទាំ និងជួសជុល', 'Pothole patching, resurfacing and drainage clearing to keep roads safe.', 'ជួសជុលរណ្ដៅ ក្រាលសាជាថ្មី និងសម្អាតលូ ដើម្បីរក្សាផ្លូវឲ្យមានសុវត្ថិភាព។', '/equipment/roller.jpg', 'per km', 'ក្នុងមួយគីឡូម៉ែត្រ', 8000, 25000, 6);

-- (3) Give the seeded showcase items and news cover photos so the cards are not blank gradients.
UPDATE portal_showcase SET cover_url = '/equipment/roadwork.jpg' WHERE cover_url IS NULL AND sort_order <= 1;
UPDATE portal_showcase SET cover_url = '/equipment/paver.jpg'    WHERE cover_url IS NULL AND sort_order = 2;
UPDATE portal_showcase SET cover_url = '/equipment/excavator.jpg' WHERE cover_url IS NULL;
UPDATE portal_news SET image_url = '/equipment/roadwork.jpg' WHERE image_url IS NULL AND sort_order <= 1;
UPDATE portal_news SET image_url = '/equipment/paver.jpg'    WHERE image_url IS NULL AND sort_order = 2;
UPDATE portal_news SET image_url = '/equipment/grader.jpg'   WHERE image_url IS NULL;
