<?php
/**
 * Admin settings for Snowfall & Winter Scene.
 *
 * @package Snowfall_Winter_Scene
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class SFWS_Settings {

	const OPTION = 'sfws_settings';
	const GROUP  = 'sfws_settings_group';

	/**
	 * Default option values.
	 *
	 * @return array
	 */
	public static function defaults() {
		return array(
			'enabled'             => 1,
			'falling_snow'        => 1,
			'snow_caps'           => 1,
			'auto_caps'           => 1,
			'auto_selector'       => 'article, .card, .woocommerce ul.products li.product, button, .button, .btn, input[type="search"], input[type="submit"], form[role="search"]',
			'dark_selector'       => '.dark, [data-theme="dark"], [data-color-scheme="dark"]',
			'scene'               => 1,
			'mobile_nav_selector' => '',
			'z_index'             => 45,
			'density'             => 1,
		);
	}

	/**
	 * Get merged settings.
	 *
	 * @return array
	 */
	public static function get() {
		$saved = get_option( self::OPTION, array() );
		if ( ! is_array( $saved ) ) {
			$saved = array();
		}
		return array_merge( self::defaults(), $saved );
	}

	public static function init() {
		add_action( 'admin_menu', array( __CLASS__, 'add_page' ) );
		add_action( 'admin_init', array( __CLASS__, 'register' ) );
		add_filter( 'plugin_action_links_' . plugin_basename( SFWS_FILE ), array( __CLASS__, 'action_links' ) );
	}

	public static function register() {
		register_setting(
			self::GROUP,
			self::OPTION,
			array(
				'type'              => 'array',
				'sanitize_callback' => array( __CLASS__, 'sanitize' ),
				'default'           => self::defaults(),
			)
		);
	}

	/**
	 * Sanitize settings submitted from the admin form.
	 *
	 * @param mixed $input Raw input.
	 * @return array
	 */
	public static function sanitize( $input ) {
		$defaults = self::defaults();
		$input    = is_array( $input ) ? $input : array();
		$out      = $defaults;

		foreach ( array( 'enabled', 'falling_snow', 'snow_caps', 'auto_caps', 'scene' ) as $flag ) {
			$out[ $flag ] = empty( $input[ $flag ] ) ? 0 : 1;
		}

		if ( isset( $input['auto_selector'] ) ) {
			$selector = trim( sanitize_text_field( wp_unslash( $input['auto_selector'] ) ) );
			$out['auto_selector'] = '' !== $selector ? $selector : $defaults['auto_selector'];
		}

		if ( isset( $input['dark_selector'] ) ) {
			$selector = trim( sanitize_text_field( wp_unslash( $input['dark_selector'] ) ) );
			$out['dark_selector'] = '' !== $selector ? $selector : $defaults['dark_selector'];
		}

		if ( isset( $input['mobile_nav_selector'] ) ) {
			$out['mobile_nav_selector'] = trim( sanitize_text_field( wp_unslash( $input['mobile_nav_selector'] ) ) );
		}

		$z_index         = isset( $input['z_index'] ) ? absint( $input['z_index'] ) : $defaults['z_index'];
		$out['z_index']  = max( 1, min( 99999, $z_index ) );
		$density         = isset( $input['density'] ) ? (float) $input['density'] : $defaults['density'];
		$out['density']  = round( max( 0.3, min( 2.5, $density ) ), 2 );

		return $out;
	}

	public static function add_page() {
		add_options_page(
			__( 'Snowfall & Winter Scene', 'snowfall-winter-scene' ),
			__( 'Snowfall & Winter Scene', 'snowfall-winter-scene' ),
			'manage_options',
			'sfws-settings',
			array( __CLASS__, 'render_page' )
		);
	}

	public static function action_links( $links ) {
		$url = admin_url( 'options-general.php?page=sfws-settings' );
		array_unshift(
			$links,
			'<a href="' . esc_url( $url ) . '">' . esc_html__( 'Settings', 'snowfall-winter-scene' ) . '</a>'
		);
		return $links;
	}

	/**
	 * Render the settings screen.
	 */
	public static function render_page() {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}
		$opt = self::get();
		?>
		<div class="wrap">
			<h1><?php echo esc_html( get_admin_page_title() ); ?></h1>
			<form action="options.php" method="post">
				<?php settings_fields( self::GROUP ); ?>
				<table class="form-table" role="presentation">
					<tr>
						<th scope="row"><?php esc_html_e( 'Winter overlay', 'snowfall-winter-scene' ); ?></th>
						<td>
							<label>
								<input type="checkbox" name="<?php echo esc_attr( self::OPTION ); ?>[enabled]" value="1" <?php checked( $opt['enabled'], 1 ); ?> />
								<?php esc_html_e( 'Enable the winter overlay on the frontend', 'snowfall-winter-scene' ); ?>
							</label>
						</td>
					</tr>
					<tr>
						<th scope="row"><?php esc_html_e( 'Modules', 'snowfall-winter-scene' ); ?></th>
						<td>
							<label>
								<input type="checkbox" name="<?php echo esc_attr( self::OPTION ); ?>[falling_snow]" value="1" <?php checked( $opt['falling_snow'], 1 ); ?> />
								<?php esc_html_e( 'Falling snow', 'snowfall-winter-scene' ); ?>
							</label><br />
							<label>
								<input type="checkbox" name="<?php echo esc_attr( self::OPTION ); ?>[snow_caps]" value="1" <?php checked( $opt['snow_caps'], 1 ); ?> />
								<?php esc_html_e( 'Snow caps on elements', 'snowfall-winter-scene' ); ?>
							</label><br />
							<label>
								<input type="checkbox" name="<?php echo esc_attr( self::OPTION ); ?>[scene]" value="1" <?php checked( $opt['scene'], 1 ); ?> />
								<?php esc_html_e( 'Bottom scene (snowman, snowball fight, skiers, kites)', 'snowfall-winter-scene' ); ?>
							</label>
						</td>
					</tr>
					<tr>
						<th scope="row"><?php esc_html_e( 'Snow caps', 'snowfall-winter-scene' ); ?></th>
						<td>
							<label>
								<input type="checkbox" name="<?php echo esc_attr( self::OPTION ); ?>[auto_caps]" value="1" <?php checked( $opt['auto_caps'], 1 ); ?> />
								<?php esc_html_e( 'Automatically detect cards, panels, buttons and inputs', 'snowfall-winter-scene' ); ?>
							</label>
							<p class="description">
								<?php esc_html_e( 'Elements with data-snowcap="card|panel|button|input" always receive a snow cap, even when auto-detection is disabled.', 'snowfall-winter-scene' ); ?>
							</p>
						</td>
					</tr>
					<tr>
						<th scope="row">
							<label for="sfws-auto-selector"><?php esc_html_e( 'Auto-detect selector', 'snowfall-winter-scene' ); ?></label>
						</th>
						<td>
							<input type="text" id="sfws-auto-selector" class="large-text code" name="<?php echo esc_attr( self::OPTION ); ?>[auto_selector]" value="<?php echo esc_attr( $opt['auto_selector'] ); ?>" />
							<p class="description"><?php esc_html_e( 'CSS selector for elements that should receive snow caps automatically. Up to 80 visible elements are used; transparent wrappers without background, border or shadow are skipped.', 'snowfall-winter-scene' ); ?></p>
						</td>
					</tr>
					<tr>
						<th scope="row">
							<label for="sfws-dark-selector"><?php esc_html_e( 'Dark mode selector', 'snowfall-winter-scene' ); ?></label>
						</th>
						<td>
							<input type="text" id="sfws-dark-selector" class="large-text code" name="<?php echo esc_attr( self::OPTION ); ?>[dark_selector]" value="<?php echo esc_attr( $opt['dark_selector'] ); ?>" />
							<p class="description"><?php esc_html_e( 'When this selector matches anywhere in the document, the snow palette switches to its dark-mode colours.', 'snowfall-winter-scene' ); ?></p>
						</td>
					</tr>
					<tr>
						<th scope="row">
							<label for="sfws-mobile-nav"><?php esc_html_e( 'Mobile bottom nav selector', 'snowfall-winter-scene' ); ?></label>
						</th>
						<td>
							<input type="text" id="sfws-mobile-nav" class="large-text code" name="<?php echo esc_attr( self::OPTION ); ?>[mobile_nav_selector]" value="<?php echo esc_attr( $opt['mobile_nav_selector'] ); ?>" />
							<p class="description"><?php esc_html_e( 'On small screens the bottom scene sits on top of this fixed element (for example a sticky mobile navigation bar). Leave empty if the theme has none.', 'snowfall-winter-scene' ); ?></p>
						</td>
					</tr>
					<tr>
						<th scope="row">
							<label for="sfws-z-index"><?php esc_html_e( 'Canvas z-index', 'snowfall-winter-scene' ); ?></label>
						</th>
						<td>
							<input type="number" id="sfws-z-index" min="1" max="99999" step="1" name="<?php echo esc_attr( self::OPTION ); ?>[z_index]" value="<?php echo esc_attr( $opt['z_index'] ); ?>" />
						</td>
					</tr>
					<tr>
						<th scope="row">
							<label for="sfws-density"><?php esc_html_e( 'Snow density', 'snowfall-winter-scene' ); ?></label>
						</th>
						<td>
							<input type="number" id="sfws-density" min="0.3" max="2.5" step="0.1" name="<?php echo esc_attr( self::OPTION ); ?>[density]" value="<?php echo esc_attr( $opt['density'] ); ?>" />
							<p class="description"><?php esc_html_e( 'Multiplier for the number of falling snowflakes (0.3 – 2.5, default 1).', 'snowfall-winter-scene' ); ?></p>
						</td>
					</tr>
				</table>
				<?php submit_button(); ?>
			</form>
		</div>
		<?php
	}
}
