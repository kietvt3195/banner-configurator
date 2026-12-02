-- SignCraft Dynamic Banner Configurator — MySQL 8 / MariaDB Schema
-- Drop-in tables + initial pricing defaults

CREATE TABLE IF NOT EXISTS banner_materials (
  id INT AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  spec_label VARCHAR(200) NOT NULL,
  rate_per_sqm DECIMAL(10,2) NOT NULL,
  allow_double_sided TINYINT(1) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS banner_finishing_options (
  id INT AUTO_INCREMENT PRIMARY KEY,
  group_key VARCHAR(40) NOT NULL,         -- 'hem', 'pole_pocket', 'eyelets'
  label VARCHAR(120) NOT NULL,
  pricing_mode ENUM('flat','per_perimeter_m','per_sqm') NOT NULL DEFAULT 'flat',
  surcharge DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS banner_settings (
  setting_key VARCHAR(64) PRIMARY KEY,
  setting_value VARCHAR(255) NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS banner_orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  job_name VARCHAR(160) NOT NULL,
  width_m DECIMAL(6,2) NOT NULL,
  height_m DECIMAL(6,2) NOT NULL,
  area_sqm DECIMAL(8,2) NOT NULL,
  sides TINYINT NOT NULL DEFAULT 1,
  material_id INT NOT NULL,
  finishing_json JSON NOT NULL,
  qty INT NOT NULL DEFAULT 1,
  turnaround VARCHAR(20) NOT NULL DEFAULT 'standard',
  shipping_method VARCHAR(20) NOT NULL DEFAULT 'ship',
  calculated_total DECIMAL(10,2) NOT NULL,
  artwork_path VARCHAR(255) NULL,
  guidelines_text TEXT NULL,
  email_proof TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_banner_material FOREIGN KEY (material_id) REFERENCES banner_materials(id)
);

INSERT INTO banner_materials (slug, name, spec_label, rate_per_sqm, allow_double_sided, is_active, sort_order) VALUES
('vinyl-13oz', '13oz Matte Scrim Vinyl Banner', '13oz indoor/outdoor matte scrim · Full-color UV print · Tear & weather resistant', 14.50, 0, 1, 1),
('vinyl-18oz', '18oz Heavy-Duty Blockout Vinyl', '18oz rigid blockout core · Zero show-through · Rated for 2-sided use', 21.00, 1, 1, 2),
('mesh-9oz', '9oz Wind-Slit Perforated Mesh', '70/30 airflow mesh · Construction fences & high-wind facades', 17.50, 0, 1, 3),
('fabric-poly', 'Wrinkle-Free Polyester Display Fabric', '9oz dye-sublimated soft fabric · Glare-free indoor trade shows', 24.00, 0, 1, 4)
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT INTO banner_finishing_options (group_key, label, pricing_mode, surcharge, is_active, sort_order) VALUES
('hem', 'Flush Cut (No Hem)', 'flat', 0.00, 1, 1),
('hem', 'All Sides — Heat-Welded Hem', 'flat', 6.00, 1, 2),
('hem', 'Reinforced Webbing Hem ($1.50/m perim)', 'per_perimeter_m', 1.50, 1, 3),
('pole_pocket', 'No Pole Pockets', 'flat', 0.00, 1, 1),
('pole_pocket', 'Top & Bottom 3" Pole Pockets', 'flat', 12.00, 1, 2),
('pole_pocket', 'Left & Right 3" Pole Pockets', 'flat', 12.00, 1, 3),
('eyelets', 'No Eyelets / Grommets', 'flat', 0.00, 1, 1),
('eyelets', 'Brass Eyelets Every 50 cm All Sides', 'flat', 8.00, 1, 2),
('eyelets', '4 Corners Brass Eyelets Only', 'flat', 3.00, 1, 3);

INSERT INTO banner_settings (setting_key, setting_value) VALUES
('min_w', '0.50'), ('max_w', '15.00'),
('min_h', '0.50'), ('max_h', '5.00'),
('min_order_floor', '25.00'),
('oversize_area_sqm', '9.00'),
('rush_fee', '25.00'),
('double_sided_pct', '65'),
('upload_max_mb', '25'),
('upload_allowed_exts', 'pdf,ai,eps,png,jpg,jpeg,tiff')
ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value);
