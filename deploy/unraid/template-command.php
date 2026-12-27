<?php
// deploy/unraid/template-command.php
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Prints the `docker run` command for an Unraid Docker template, made by Unraid's own code.

// Usage (on the Unraid server):  php template-command.php /boot/config/plugins/dockerMan/templates-user/my-<name>.xml
// The same command Unraid's Docker tab runs for the template (xmlToCommand in its Helpers.php), so
// a container made this way is one the Docker tab manages as its own.
$docroot = '/usr/local/emhttp';
$var = parse_ini_file('/var/local/emhttp/var.ini');
$driver = @parse_ini_file('/var/local/emhttp/network.ini') ?: [];
require_once "$docroot/plugins/dynamix.docker.manager/include/DockerClient.php";
require_once "$docroot/plugins/dynamix.docker.manager/include/Helpers.php";
$custom = DockerUtil::custom();
$subnet = DockerUtil::network($custom);
[$cmd, $name, $repo] = xmlToCommand($argv[1]);
echo $cmd, "\n";
