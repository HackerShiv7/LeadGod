CREATE TABLE `agent_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`company_id` text NOT NULL,
	`status` text DEFAULT 'running' NOT NULL,
	`input` text NOT NULL,
	`steps` text DEFAULT '[]' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
DROP INDEX "activity_ws";--> statement-breakpoint
DROP INDEX "activity_type";--> statement-breakpoint
DROP INDEX "audit_ws";--> statement-breakpoint
DROP INDEX "autopilot_settings_company_id_unique";--> statement-breakpoint
DROP INDEX "signal_unique";--> statement-breakpoint
DROP INDEX "cl_unique";--> statement-breakpoint
DROP INDEX "cl_next";--> statement-breakpoint
DROP INDEX "campaigns_company";--> statement-breakpoint
DROP INDEX "companies_ws";--> statement-breakpoint
DROP INDEX "company_profiles_company_id_unique";--> statement-breakpoint
DROP INDEX "contact_unique";--> statement-breakpoint
DROP INDEX "contacts_ws";--> statement-breakpoint
DROP INDEX "contacts_email";--> statement-breakpoint
DROP INDEX "conv_ws";--> statement-breakpoint
DROP INDEX "digest_unique";--> statement-breakpoint
DROP INDEX "dc_source_unique";--> statement-breakpoint
DROP INDEX "dc_domain";--> statement-breakpoint
DROP INDEX "dc_status";--> statement-breakpoint
DROP INDEX "djobs_company";--> statement-breakpoint
DROP INDEX "mailbox_unique";--> statement-breakpoint
DROP INDEX "email_messages_idempotency_key_unique";--> statement-breakpoint
DROP INDEX "msg_queue";--> statement-breakpoint
DROP INDEX "msg_account_day";--> statement-breakpoint
DROP INDEX "msg_conv";--> statement-breakpoint
DROP INDEX "seq_unique";--> statement-breakpoint
DROP INDEX "verif_contact";--> statement-breakpoint
DROP INDEX "verif_email";--> statement-breakpoint
DROP INDEX "enrich_contact";--> statement-breakpoint
DROP INDEX "briefs_company";--> statement-breakpoint
DROP INDEX "membership_unique";--> statement-breakpoint
DROP INDEX "provcred_unique";--> statement-breakpoint
DROP INDEX "usage_ws";--> statement-breakpoint
DROP INDEX "reply_unique";--> statement-breakpoint
DROP INDEX "scheduled_jobs_idempotency_key_unique";--> statement-breakpoint
DROP INDEX "jobs_due";--> statement-breakpoint
DROP INDEX "squeries_job";--> statement-breakpoint
DROP INDEX "sessions_token_hash_unique";--> statement-breakpoint
DROP INDEX "sessions_user";--> statement-breakpoint
DROP INDEX "suppression_unique";--> statement-breakpoint
DROP INDEX "users_email_unique";--> statement-breakpoint
ALTER TABLE `workspaces` ALTER COLUMN "product_name" TO "product_name" text NOT NULL DEFAULT 'LeadGod';--> statement-breakpoint
CREATE INDEX `activity_ws` ON `activity_logs` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `activity_type` ON `activity_logs` (`workspace_id`,`type`);--> statement-breakpoint
CREATE INDEX `audit_ws` ON `audit_logs` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `autopilot_settings_company_id_unique` ON `autopilot_settings` (`company_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `signal_unique` ON `buying_signals` (`discovered_company_id`,`type`);--> statement-breakpoint
CREATE UNIQUE INDEX `cl_unique` ON `campaign_leads` (`campaign_id`,`contact_id`);--> statement-breakpoint
CREATE INDEX `cl_next` ON `campaign_leads` (`status`,`next_send_at`);--> statement-breakpoint
CREATE INDEX `campaigns_company` ON `campaigns` (`company_id`,`status`);--> statement-breakpoint
CREATE INDEX `companies_ws` ON `companies` (`workspace_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `company_profiles_company_id_unique` ON `company_profiles` (`company_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `contact_unique` ON `contacts` (`discovered_company_id`,`full_name`);--> statement-breakpoint
CREATE INDEX `contacts_ws` ON `contacts` (`workspace_id`);--> statement-breakpoint
CREATE INDEX `contacts_email` ON `contacts` (`workspace_id`,`email`);--> statement-breakpoint
CREATE INDEX `conv_ws` ON `conversations` (`workspace_id`,`last_message_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `digest_unique` ON `daily_digests` (`workspace_id`,`kind`,`date`,`company_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `dc_source_unique` ON `discovered_companies` (`company_id`,`source`,`source_ref`);--> statement-breakpoint
CREATE INDEX `dc_domain` ON `discovered_companies` (`company_id`,`domain`);--> statement-breakpoint
CREATE INDEX `dc_status` ON `discovered_companies` (`workspace_id`,`status`);--> statement-breakpoint
CREATE INDEX `djobs_company` ON `discovery_jobs` (`company_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `mailbox_unique` ON `email_accounts` (`workspace_id`,`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `email_messages_idempotency_key_unique` ON `email_messages` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `msg_queue` ON `email_messages` (`status`,`scheduled_for`);--> statement-breakpoint
CREATE INDEX `msg_account_day` ON `email_messages` (`email_account_id`,`sent_at`);--> statement-breakpoint
CREATE INDEX `msg_conv` ON `email_messages` (`conversation_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `seq_unique` ON `email_sequences` (`campaign_lead_id`,`step`);--> statement-breakpoint
CREATE INDEX `verif_contact` ON `email_verifications` (`contact_id`);--> statement-breakpoint
CREATE INDEX `verif_email` ON `email_verifications` (`workspace_id`,`email`);--> statement-breakpoint
CREATE INDEX `enrich_contact` ON `enrichment_records` (`contact_id`);--> statement-breakpoint
CREATE INDEX `briefs_company` ON `lead_briefs` (`company_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `membership_unique` ON `memberships` (`workspace_id`,`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `provcred_unique` ON `provider_credentials` (`workspace_id`,`provider`);--> statement-breakpoint
CREATE INDEX `usage_ws` ON `provider_usage` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `reply_unique` ON `replies` (`workspace_id`,`provider_message_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `scheduled_jobs_idempotency_key_unique` ON `scheduled_jobs` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `jobs_due` ON `scheduled_jobs` (`status`,`run_at`);--> statement-breakpoint
CREATE INDEX `squeries_job` ON `search_queries` (`job_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_token_hash_unique` ON `sessions` (`token_hash`);--> statement-breakpoint
CREATE INDEX `sessions_user` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `suppression_unique` ON `suppression_list` (`workspace_id`,`value`);--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
ALTER TABLE `company_profiles` ADD `booking_url` text DEFAULT '' NOT NULL;