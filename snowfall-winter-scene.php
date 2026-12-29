<?php
/**
 * Plugin Name:       Snowfall & Winter Scene
 * Plugin URI:        https://github.com/raaaas/snowfall-winter-scene
 * Description:       Adds a lightweight, theme-agnostic winter overlay: fine falling snow, snow caps settling on cards/buttons/inputs, and a tiny animated snowbank scene fixed to the bottom of the viewport. The overlay initialises only after page load, runs at ~30fps and respects prefers-reduced-motion.
 * Version:           1.0.0
 * Requires at least: 5.8
 * Requires PHP:      7.4
 * Author:            raas
 * Author URI:        https://github.com/raaaas
 * License:           GPLv2 or later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       snowfall-winter-scene
 * Domain Path:       /languages
 *
 * @package Snowfall_Winter_Scene
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'SFWS_VERSION', '1.0.0' );
define( 'SFWS_FILE', __FILE__ );
define( 'SFWS_DIR', plugin_dir_path( __FILE__ ) );
define( 'SFWS_URL', plugin_dir_url( __FILE__ ) );

require_once SFWS_DIR . 'includes/class-sfws-settings.php';
require_once SFWS_DIR . 'includes/class-sfws-frontend.php';

add_action(
	'plugins_loaded',
	static function () {
		SFWS_Settings::init();
		SFWS_Frontend::init();
	}
);
