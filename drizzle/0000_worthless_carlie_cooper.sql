CREATE TABLE `activity_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`company_id` text,
	`type` text NOT NULL,
	`message` text NOT NULL,
	`entity_type` text,
	`entity_id` text,
	`meta` text DEFAULT '{}' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `activity_ws` ON `activity_logs` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `activity_type` ON `activity_logs` (`workspace_id`,`type`);--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`actor_type` text NOT NULL,
	`actor_id` text,
	`action` text NOT NULL,
	`entity_type` text,
	`entity_id` text,
	`meta` text DEFAULT '{}' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `audit_ws` ON `audit_logs` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `autopilot_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`company_id` text NOT NULL,
	`enabled` integer DEFAULT false NOT NULL,
	`run_hour` integer DEFAULT 10 NOT NULL,
	`timezone` text DEFAULT 'America/New_York' NOT NULL,
	`daily_lead_limit` integer DEFAULT 5 NOT NULL,
	`min_fit_score` integer DEFAULT 7 NOT NULL,
	`target_campaign_ids` text DEFAULT '[]' NOT NULL,
	`fresh_copy` integer DEFAULT true NOT NULL,
	`digest_email` text DEFAULT '' NOT NULL,
	`manual_approval` integer DEFAULT true NOT NULL,
	`discovery_enabled` integer DEFAULT true NOT NULL,
	`last_run_at` integer,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `autopilot_settings_company_id_unique` ON `autopilot_settings` (`company_id`);--> statement-breakpoint
CREATE TABLE `buying_signals` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`discovered_company_id` text NOT NULL,
	`type` text NOT NULL,
	`name` text NOT NULL,
	`evidence` text NOT NULL,
	`source_url` text NOT NULL,
	`confidence` real NOT NULL,
	`why_it_matters` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`discovered_company_id`) REFERENCES `discovered_companies`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `signal_unique` ON `buying_signals` (`discovered_company_id`,`type`);--> statement-breakpoint
CREATE TABLE `campaign_leads` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`campaign_id` text NOT NULL,
	`contact_id` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`current_step` integer DEFAULT 0 NOT NULL,
	`next_send_at` integer,
	`added_by` text DEFAULT 'user' NOT NULL,
	`blocked_reason` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cl_unique` ON `campaign_leads` (`campaign_id`,`contact_id`);--> statement-breakpoint
CREATE INDEX `cl_next` ON `campaign_leads` (`status`,`next_send_at`);--> statement-breakpoint
CREATE TABLE `campaigns` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`company_id` text NOT NULL,
	`brief_id` text,
	`name` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`email_account_id` text,
	`daily_limit` integer DEFAULT 20 NOT NULL,
	`tone` text DEFAULT 'friendly, direct' NOT NULL,
	`cta` text DEFAULT 'Worth a 15-minute call next week?' NOT NULL,
	`follow_up_delays` text DEFAULT '[0,3,5]' NOT NULL,
	`allow_risky` integer DEFAULT false NOT NULL,
	`approved_at` integer,
	`approved_by` text,
	`started_at` integer,
	`paused_at` integer,
	`completed_at` integer,
	`failure_reason` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`brief_id`) REFERENCES `lead_briefs`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`email_account_id`) REFERENCES `email_accounts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `campaigns_company` ON `campaigns` (`company_id`,`status`);--> statement-breakpoint
CREATE TABLE `companies` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`name` text NOT NULL,
	`website` text NOT NULL,
	`system_enabled` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `companies_ws` ON `companies` (`workspace_id`);--> statement-breakpoint
CREATE TABLE `company_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`company_id` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`products_services` text DEFAULT '' NOT NULL,
	`target_industries` text DEFAULT '[]' NOT NULL,
	`ideal_customer_profile` text DEFAULT '' NOT NULL,
	`target_countries` text DEFAULT '[]' NOT NULL,
	`target_regions` text DEFAULT '[]' NOT NULL,
	`company_size` text DEFAULT '' NOT NULL,
	`pain_points` text DEFAULT '' NOT NULL,
	`usps` text DEFAULT '' NOT NULL,
	`competitors` text DEFAULT '' NOT NULL,
	`excluded_industries` text DEFAULT '[]' NOT NULL,
	`preferred_sources` text DEFAULT '["osm"]' NOT NULL,
	`sender_name` text DEFAULT '' NOT NULL,
	`postal_address` text DEFAULT '' NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `company_profiles_company_id_unique` ON `company_profiles` (`company_id`);--> statement-breakpoint
CREATE TABLE `contacts` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`discovered_company_id` text NOT NULL,
	`full_name` text NOT NULL,
	`first_name` text DEFAULT '' NOT NULL,
	`last_name` text DEFAULT '' NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`seniority` text DEFAULT 'other' NOT NULL,
	`bio` text DEFAULT '' NOT NULL,
	`links` text DEFAULT '[]' NOT NULL,
	`expertise` text DEFAULT '[]' NOT NULL,
	`business_context` text DEFAULT '' NOT NULL,
	`contact_source` text NOT NULL,
	`source_url` text,
	`audience_size` integer,
	`fit_score` integer,
	`fit_reasoning` text,
	`confidence` real DEFAULT 0.5 NOT NULL,
	`email` text,
	`email_status` text DEFAULT 'UNKNOWN' NOT NULL,
	`is_demo` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`discovered_company_id`) REFERENCES `discovered_companies`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `contact_unique` ON `contacts` (`discovered_company_id`,`full_name`);--> statement-breakpoint
CREATE INDEX `contacts_ws` ON `contacts` (`workspace_id`);--> statement-breakpoint
CREATE INDEX `contacts_email` ON `contacts` (`workspace_id`,`email`);--> statement-breakpoint
CREATE TABLE `conversations` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`company_id` text,
	`contact_id` text,
	`email_account_id` text,
	`campaign_lead_id` text,
	`subject` text NOT NULL,
	`counterpart_email` text NOT NULL,
	`classification` text,
	`needs_attention` integer DEFAULT false NOT NULL,
	`escalated` integer DEFAULT false NOT NULL,
	`escalation_reason` text,
	`status` text DEFAULT 'open' NOT NULL,
	`last_message_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`email_account_id`) REFERENCES `email_accounts`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`campaign_lead_id`) REFERENCES `campaign_leads`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `conv_ws` ON `conversations` (`workspace_id`,`last_message_at`);--> statement-breakpoint
CREATE TABLE `daily_digests` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`company_id` text,
	`kind` text NOT NULL,
	`date` text NOT NULL,
	`data` text NOT NULL,
	`sent_to` text,
	`sent_at` integer,
	`send_error` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `digest_unique` ON `daily_digests` (`workspace_id`,`kind`,`date`,`company_id`);--> statement-breakpoint
CREATE TABLE `discovered_companies` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`company_id` text NOT NULL,
	`brief_id` text,
	`name` text NOT NULL,
	`domain` text,
	`website` text,
	`phone` text,
	`address` text,
	`city` text,
	`region` text,
	`country` text,
	`lat` real,
	`lon` real,
	`industry` text,
	`description` text,
	`employee_estimate` text,
	`source` text NOT NULL,
	`source_ref` text NOT NULL,
	`source_url` text,
	`is_demo` integer DEFAULT false NOT NULL,
	`job_id` text,
	`query_id` text,
	`status` text DEFAULT 'new' NOT NULL,
	`fit_score` integer,
	`fit_reasoning` text,
	`analyzed_at` integer,
	`last_error` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`last_seen_at` integer,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`brief_id`) REFERENCES `lead_briefs`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`job_id`) REFERENCES `discovery_jobs`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`query_id`) REFERENCES `search_queries`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `dc_source_unique` ON `discovered_companies` (`company_id`,`source`,`source_ref`);--> statement-breakpoint
CREATE INDEX `dc_domain` ON `discovered_companies` (`company_id`,`domain`);--> statement-breakpoint
CREATE INDEX `dc_status` ON `discovered_companies` (`workspace_id`,`status`);--> statement-breakpoint
CREATE TABLE `discovery_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`company_id` text NOT NULL,
	`brief_id` text,
	`kind` text NOT NULL,
	`provider` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`estimated_cost_cents` integer DEFAULT 0 NOT NULL,
	`actual_cost_cents` integer DEFAULT 0 NOT NULL,
	`approved_at` integer,
	`approved_by` text,
	`results_count` integer DEFAULT 0 NOT NULL,
	`new_count` integer DEFAULT 0 NOT NULL,
	`error` text,
	`log` text DEFAULT '[]' NOT NULL,
	`started_at` integer,
	`finished_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`brief_id`) REFERENCES `lead_briefs`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `djobs_company` ON `discovery_jobs` (`company_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `email_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`company_id` text,
	`provider` text NOT NULL,
	`email` text NOT NULL,
	`display_name` text DEFAULT '' NOT NULL,
	`credentials_enc` text,
	`daily_limit` integer DEFAULT 30 NOT NULL,
	`hourly_limit` integer DEFAULT 10 NOT NULL,
	`office_hours_start` text DEFAULT '09:00' NOT NULL,
	`office_hours_end` text DEFAULT '17:00' NOT NULL,
	`timezone` text DEFAULT 'America/New_York' NOT NULL,
	`send_days` text DEFAULT '[1,2,3,4,5]' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`last_error` text,
	`last_sync_at` integer,
	`sync_cursor` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mailbox_unique` ON `email_accounts` (`workspace_id`,`email`);--> statement-breakpoint
CREATE TABLE `email_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`campaign_lead_id` text,
	`conversation_id` text,
	`email_account_id` text,
	`contact_id` text,
	`direction` text DEFAULT 'outbound' NOT NULL,
	`kind` text DEFAULT 'sequence' NOT NULL,
	`step` integer,
	`to_email` text NOT NULL,
	`from_email` text NOT NULL,
	`subject` text NOT NULL,
	`body` text NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`scheduled_for` integer,
	`sent_at` integer,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_error` text,
	`provider_message_id` text,
	`message_id_header` text,
	`in_reply_to` text,
	`thread_id` text,
	`idempotency_key` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`campaign_lead_id`) REFERENCES `campaign_leads`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`email_account_id`) REFERENCES `email_accounts`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `email_messages_idempotency_key_unique` ON `email_messages` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `msg_queue` ON `email_messages` (`status`,`scheduled_for`);--> statement-breakpoint
CREATE INDEX `msg_account_day` ON `email_messages` (`email_account_id`,`sent_at`);--> statement-breakpoint
CREATE INDEX `msg_conv` ON `email_messages` (`conversation_id`);--> statement-breakpoint
CREATE TABLE `email_sequences` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`campaign_lead_id` text NOT NULL,
	`step` integer NOT NULL,
	`subject` text NOT NULL,
	`body` text NOT NULL,
	`delay_days` integer DEFAULT 0 NOT NULL,
	`generated_by` text NOT NULL,
	`model` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`edited_at` integer,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`campaign_lead_id`) REFERENCES `campaign_leads`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `seq_unique` ON `email_sequences` (`campaign_lead_id`,`step`);--> statement-breakpoint
CREATE TABLE `email_verifications` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`contact_id` text,
	`email` text NOT NULL,
	`status` text NOT NULL,
	`deliverable` integer DEFAULT false NOT NULL,
	`mx_host` text,
	`mx_provider` text,
	`pattern` text,
	`method` text NOT NULL,
	`provider` text NOT NULL,
	`catch_all` integer,
	`details` text DEFAULT '{}' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `verif_contact` ON `email_verifications` (`contact_id`);--> statement-breakpoint
CREATE INDEX `verif_email` ON `email_verifications` (`workspace_id`,`email`);--> statement-breakpoint
CREATE TABLE `enrichment_records` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`discovered_company_id` text,
	`contact_id` text,
	`provider` text NOT NULL,
	`field` text NOT NULL,
	`value` text NOT NULL,
	`source_url` text,
	`confidence` real DEFAULT 0.5 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`discovered_company_id`) REFERENCES `discovered_companies`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `enrich_contact` ON `enrichment_records` (`contact_id`);--> statement-breakpoint
CREATE TABLE `lead_briefs` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`company_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`target_location` text DEFAULT '' NOT NULL,
	`target_industry` text DEFAULT '' NOT NULL,
	`company_size` text DEFAULT '' NOT NULL,
	`lead_requirements` text DEFAULT '' NOT NULL,
	`min_fit_score` integer DEFAULT 6 NOT NULL,
	`daily_lead_target` integer DEFAULT 10 NOT NULL,
	`execution_mode` text DEFAULT 'QUEUE' NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`last_run_at` integer,
	`archived` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `briefs_company` ON `lead_briefs` (`company_id`);--> statement-breakpoint
CREATE TABLE `memberships` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text DEFAULT 'member' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `membership_unique` ON `memberships` (`workspace_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `provider_credentials` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`provider` text NOT NULL,
	`key_enc` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `provcred_unique` ON `provider_credentials` (`workspace_id`,`provider`);--> statement-breakpoint
CREATE TABLE `provider_usage` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`provider` text NOT NULL,
	`operation` text NOT NULL,
	`units` integer DEFAULT 1 NOT NULL,
	`cost_cents` integer DEFAULT 0 NOT NULL,
	`job_id` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `usage_ws` ON `provider_usage` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `replies` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`conversation_id` text NOT NULL,
	`email_message_id` text,
	`from_email` text NOT NULL,
	`subject` text NOT NULL,
	`body` text NOT NULL,
	`received_at` integer NOT NULL,
	`classification` text NOT NULL,
	`confidence` real DEFAULT 0.5 NOT NULL,
	`classified_by` text NOT NULL,
	`sensitive` integer DEFAULT false NOT NULL,
	`sensitive_reason` text,
	`suggested_draft` text,
	`draft_status` text DEFAULT 'none' NOT NULL,
	`provider_message_id` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`email_message_id`) REFERENCES `email_messages`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reply_unique` ON `replies` (`workspace_id`,`provider_message_id`);--> statement-breakpoint
CREATE TABLE `scheduled_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text,
	`type` text NOT NULL,
	`payload` text DEFAULT '{}' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`run_at` integer NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`max_attempts` integer DEFAULT 3 NOT NULL,
	`last_error` text,
	`idempotency_key` text,
	`locked_at` integer,
	`locked_by` text,
	`finished_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `scheduled_jobs_idempotency_key_unique` ON `scheduled_jobs` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `jobs_due` ON `scheduled_jobs` (`status`,`run_at`);--> statement-breakpoint
CREATE TABLE `search_queries` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`company_id` text NOT NULL,
	`job_id` text,
	`brief_id` text,
	`provider` text NOT NULL,
	`query` text NOT NULL,
	`params` text DEFAULT '{}' NOT NULL,
	`rationale` text DEFAULT '' NOT NULL,
	`generated_by` text DEFAULT 'ai' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`results_count` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`job_id`) REFERENCES `discovery_jobs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`brief_id`) REFERENCES `lead_briefs`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `squeries_job` ON `search_queries` (`job_id`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`token_hash` text NOT NULL,
	`user_id` text NOT NULL,
	`workspace_id` text,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_token_hash_unique` ON `sessions` (`token_hash`);--> statement-breakpoint
CREATE INDEX `sessions_user` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `suppression_list` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`value` text NOT NULL,
	`kind` text NOT NULL,
	`reason` text NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `suppression_unique` ON `suppression_list` (`workspace_id`,`value`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`password_hash` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE TABLE `workspaces` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`product_name` text DEFAULT 'LeadPilot AI' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
