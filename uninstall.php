<?php
/**
 * Uninstall Snowfall & Winter Scene: remove the stored settings.
 *
 * @package Snowfall_Winter_Scene
 */

if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}

delete_option( 'sfws_settings' );

if ( is_multisite() ) {
	$sfws_site_ids = get_sites( array( 'fields' => 'ids', 'number' => 0 ) );
	foreach ( $sfws_site_ids as $sfws_site_id ) {
		switch_to_blog( $sfws_site_id );
		delete_option( 'sfws_settings' );
		restore_current_blog();
	}
}
