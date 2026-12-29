<?php
/**
 * Frontend asset loading for Snowfall & Winter Scene.
 *
 * @package Snowfall_Winter_Scene
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class SFWS_Frontend {

	public static function init() {
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'enqueue' ), 20 );
	}

	/**
	 * Whether any visual module is active.
	 *
	 * @param array $opt Settings.
	 * @return bool
	 */
	protected static function has_active_module( $opt ) {
		return ! empty( $opt['falling_snow'] ) || ! empty( $opt['snow_caps'] ) || ! empty( $opt['scene'] );
	}

	public static function enqueue() {
		if ( is_admin() || is_feed() || is_embed() ) {
			return;
		}

		$opt = SFWS_Settings::get();

		$load = ! empty( $opt['enabled'] ) && self::has_active_module( $opt );
		$load = (bool) apply_filters( 'sfws_should_load', $load, $opt );

		if ( ! $load ) {
			return;
		}

		wp_enqueue_style(
			'sfws-winter',
			SFWS_URL . 'assets/css/snowfall-winter-scene.css',
			array(),
			SFWS_VERSION
		);

		wp_enqueue_script(
			'sfws-snowfall',
			SFWS_URL . 'assets/js/snowfall-winter-scene.js',
			array(),
			SFWS_VERSION,
			true
		);

		$config = array(
			'fallingSnow'        => ! empty( $opt['falling_snow'] ),
			'snowCaps'           => ! empty( $opt['snow_caps'] ),
			'autoCaps'           => ! empty( $opt['auto_caps'] ),
			'autoSelector'       => (string) $opt['auto_selector'],
			'darkSelector'       => (string) $opt['dark_selector'],
			'scene'              => ! empty( $opt['scene'] ),
			'mobileNavSelector'  => (string) $opt['mobile_nav_selector'],
			'zIndex'             => (int) $opt['z_index'],
			'density'            => (float) $opt['density'],
		);

		$config = apply_filters( 'sfws_config', $config, $opt );

		wp_add_inline_script(
			'sfws-snowfall',
			'window.SFWS_CONFIG = ' . wp_json_encode( $config ) . ';',
			'before'
		);
	}
}
